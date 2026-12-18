import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { ZlarApprover } from '../dist/nodes/ZlarApprover/ZlarApprover.node.js';
import { canonical } from '../dist/nodes/approval.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pin = publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
const meta = { workflow_id: 'wf', execution_id: 'run' };
function context(params, send) {
	params = { resource: 'approval', operation: 'requestApproval', ...params };
	return {
		getCredentials: async (name) => {
			assert.equal(name, 'zlarApi');
			return { publicKey: pin };
		},
		setMetadata: (metadata) => assert.equal(metadata.resumeMode, 'reexecute'),
		getWorkflow: () => ({ id: 'wf' }),
		getExecutionId: () => 'run',
		getContext: () => ({}),
		getWorkflowDataProxy: () => ({ $runIndex: 0 }),
		getNode: () => ({ id: 'node' }),
		getExecutionCancelSignal: () => undefined,
		putExecutionToWait: async () => {},
		getInputData: () => [{ json: { invoice: 123 } }],
		getNodeParameter: (key, i, def) => params[key] ?? def,
		helpers: {
			httpRequestWithAuthentication: async (cred, options) => {
				assert.equal(cred, 'zlarApi');
				assert.equal(options.disableFollowRedirect, true);
				assert.equal(options.maxRedirects, 0);
				return send(options);
			},
		},
	};
}
const node = new ZlarApprover();
function signed(options, status) {
	const result = {
		v: 1,
		type: 'approval_result',
		status,
		approval_id: 'abc',
		metadata: meta,
		...(options.body.approver ? { approver: options.body.approver } : {}),
		idempotency_key: options.headers['Idempotency-Key'],
		decided_at: Math.floor(Date.now() / 1000),
		receipt: { body: { outcome: 'committed' } },
		request_sha256: createHash('sha256').update(canonical(options.body)).digest('hex'),
	};
	const signature = sign('sha256', Buffer.from('ZLAR-APPROVAL-RESULT-V1\0' + canonical(result)), {
		key: privateKey,
		dsaEncoding: 'ieee-p1363',
	}).toString('base64url');
	return {
		approval_id: 'abc',
		status,
		expires_at: options.body.expires_at,
		decision: { result, signature },
	};
}

test('pending polls once, preserves input, links the approved item', async () => {
	let created;
	const ctx = context({ pollSeconds: 5 }, (opts) => {
		if (opts.method === 'POST') {
			created = opts;
			assert.equal(opts.body.approver, undefined);
			return { approval_id: 'abc', status: 'awaiting_approval', expires_at: opts.body.expires_at };
		}
		assert.equal(opts.url, 'https://approvals.zlar.ai/v1/approvals/abc');
		return signed(created, 'approved');
	});
	const state = {};
	ctx.getContext = () => state;
	assert.deepEqual(await node.execute.call(ctx), [[], [], []]);
	const [approved, no, expired] = await node.execute.call(ctx);
	assert.equal(approved[0].json.zlar.approvalId, 'abc');
	assert.equal(approved[0].json.invoice, 123);
	assert.deepEqual(approved[0].pairedItem, { item: 0 });
	assert.deepEqual([no, expired], [[], []]);
});
test('only approved goes down the action path', async () => {
	for (const status of ['refused', 'cancelled', 'expired']) {
		const outputs = await node.execute.call(context({}, (opts) => signed(opts, status)));
		assert.equal(outputs[0].length, 0);
		assert.equal(outputs[status === 'refused' ? 1 : 2][0].json.zlar.status, status);
	}
});
test('tampered decision, cancellation and missing keys fail closed', async () => {
	await assert.rejects(
		node.execute.call(
			context({}, (opts) => {
				const row = signed(opts, 'refused');
				row.status = row.decision.result.status = 'approved';
				return row;
			}),
		),
		/Invalid signed/,
	);
	const ctx = context({}, () => assert.fail('No HTTP request expected'));
	ctx.getExecutionCancelSignal = () => AbortSignal.abort();
	await assert.rejects(node.execute.call(ctx), { name: 'AbortError' });
	ctx.getCredentials = async () => ({ publicKey: '' });
	await assert.rejects(node.execute.call(ctx), /public key/);
});
test('outcomes bind to workflow and execution, reject wrong acknowledgement', async () => {
	for (const status of ['executed', 'failed', 'unknown']) {
		const params = {
			resource: 'execution',
			operation: 'reportOutcome',
			status,
			approvalId: 'abc',
			reasonCode: status === 'failed' ? 'demo_error' : '',
			additionalOptions: {
				externalRef: 'inv',
				reasonCode: status === 'unknown' ? 'demo_error' : 'ignored',
			},
		};
		const result = await node.execute.call(
			context(params, (opts) => {
				assert.equal(opts.url, 'https://approvals.zlar.ai/v1/approvals/abc/outcome');
				assert.deepEqual(opts.body, {
					...meta,
					status,
					external_ref: 'inv',
					...(status === 'executed' ? {} : { reason_code: 'demo_error' }),
				});
				return {
					approval_id: 'abc',
					status: 'approved',
					execution: { ...opts.body, source: 'workflow' },
				};
			}),
		);
		assert.equal(result[0][0].json.zlarOutcome.status, status);
		await assert.rejects(
			node.execute.call(
				context(params, (opts) => ({
					approval_id: 'abc',
					status: 'approved',
					execution: { ...opts.body, source: 'workflow', execution_id: 'other' },
				})),
			),
			/Unexpected ZLAR/,
		);
	}
});

test('request persists a pending request and verifies on resume without recreating it', async () => {
	const state = {};
	const calls = [];
	const waits = [];
	let created;
	const ctx = context(
		{ title: 'original', description: 'execute once', additionalOptions: { approver: 'demo.phone' } },
		(opts) => {
			calls.push(opts.method);
			if (opts.method === 'POST') {
				created = opts;
				assert.equal(opts.body.approver, 'demo.phone');
				return { approval_id: 'abc', status: 'awaiting_approval', expires_at: opts.body.expires_at };
			}
			return signed(created, 'approved');
		},
	);
	ctx.getContext = () => state;
	ctx.putExecutionToWait = async (date) => waits.push(date);
	assert.deepEqual(await node.execute.call(ctx), [[], [], []]);
	assert.equal(waits.length, 1);
	const restored = JSON.parse(JSON.stringify(state));
	ctx.getContext = () => restored;
	const params = ctx.getNodeParameter;
	ctx.getNodeParameter = (key, i, d) => (key === 'title' ? 'changed on resume' : params(key, i, d));
	const result = await node.execute.call(ctx);
	assert.deepEqual(calls, ['POST', 'GET']);
	assert.equal(result[0][0].json.zlar.status, 'approved');
	assert.equal(restored.pendingApproval, undefined);
});

test('failed outcomes require a reason even when an optional unknown reason was set', async () => {
	const ctx = context(
		{
			resource: 'execution',
			operation: 'reportOutcome',
			approvalId: 'abc',
			status: 'failed',
			additionalOptions: { reasonCode: 'timeout' },
		},
		() => assert.fail('Unexpected request'),
	);
	await assert.rejects(node.execute.call(ctx), /valid ZLAR reason code/);
});

test('rejects mismatched selectors, invalid intervals and multiple requests before sending', async () => {
	const ctx = context({ resource: 'execution' }, () => assert.fail());
	await assert.rejects(node.execute.call(ctx), /valid ZLAR resource/);
	await assert.rejects(node.execute.call(context({ pollSeconds: 1 }, () => assert.fail())), /interval/);
	const batch = context({}, () => assert.fail());
	batch.getInputData = () => [{ json: {} }, { json: {} }];
	await assert.rejects(node.execute.call(batch), /Loop Over Items/);
});

test('rejects valid signatures for a different original request', async () => {
	await assert.rejects(
		node.execute.call(
			context({}, (opts) => signed({ ...opts, body: { ...opts.body, title: 'other' } }, 'approved')),
		),
		/Invalid signed/,
	);
});

test('a transport retry preserves the idempotency key and original deadline', async () => {
	const state = {};
	const requests = [];
	const ctx = context({ title: 'review' }, (opts) => {
		requests.push(opts);
		if (requests.length === 1) throw Error('network interruption');
		return signed(opts, 'approved');
	});
	ctx.getContext = () => state;
	await assert.rejects(node.execute.call(ctx), /network interruption/);
	const first = requests[0];
	const key = first.headers['Idempotency-Key'];
	assert.equal(state[key], first.body.expires_at);
	const get = ctx.getNodeParameter;
	ctx.getNodeParameter = (name, i, d) => (name === 'expiresIn' ? 900 : get(name, i, d));
	await node.execute.call(ctx);
	assert.equal(requests[1].headers['Idempotency-Key'], key);
	assert.deepEqual(requests[1].body, first.body);
});

test('credential domain restrictions prevent requests to disallowed hosts', async () => {
	const ctx = context({}, () => assert.fail('No HTTP request expected'));
	ctx.getCredentials = async () => ({
		publicKey: pin,
		allowedHttpRequestDomains: 'domains',
		allowedDomains: 'other.example',
	});
	await assert.rejects(node.execute.call(ctx), /Allow approvals/);
});
