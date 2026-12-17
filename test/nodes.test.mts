import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { ZlarRequestApproval } from '../dist/nodes/ZlarRequestApproval/ZlarRequestApproval.node.js';
import { ZlarReportOutcome } from '../dist/nodes/ZlarReportOutcome/ZlarReportOutcome.node.js';
import { canonical } from '../dist/nodes/approval.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pin = publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
const meta = { workflow_id: 'wf', execution_id: 'run' };
function context(params, send) {
	return {
		getCredentials: async () => ({
			allowedHttpRequestDomains: 'domains',
			allowedDomains: 'approvals.zlar.ai',
		}),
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
				assert.equal(cred, 'httpBearerAuth');
				assert.equal(options.disableFollowRedirect, true);
				assert.equal(options.maxRedirects, 0);
				return send(options);
			},
		},
	};
}
const request = new ZlarRequestApproval();
const outcome = new ZlarReportOutcome();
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
	const ctx = context({ publicKey: pin, pollSeconds: 5 }, (opts) => {
		if (opts.method === 'POST') {
			created = opts;
			assert.equal(opts.body.approver, undefined);
			return { approval_id: 'abc', status: 'awaiting_approval', expires_at: opts.body.expires_at };
		}
		assert.equal(opts.url, 'https://approvals.zlar.ai/v1/approvals/abc');
		return signed(created, 'approved');
	});
	const [approved, no, expired] = await request.execute.call(ctx);
	assert.equal(approved[0].json.zlar.approvalId, 'abc');
	assert.equal(approved[0].json.invoice, 123);
	assert.deepEqual(approved[0].pairedItem, { item: 0 });
	assert.deepEqual([no, expired], [[], []]);
});
test('only approved goes down the action path', async () => {
	for (const status of ['refused', 'cancelled', 'expired']) {
		const outputs = await request.execute.call(
			context({ publicKey: pin }, (opts) => signed(opts, status)),
		);
		assert.equal(outputs[0].length, 0);
		assert.equal(outputs[status === 'refused' ? 1 : 2][0].json.zlar.status, status);
	}
});
test('tampered decision, cancellation and credential restrictions fail closed', async () => {
	await assert.rejects(
		request.execute.call(
			context({ publicKey: pin }, (opts) => {
				const row = signed(opts, 'refused');
				row.status = row.decision.result.status = 'approved';
				return row;
			}),
		),
		/Invalid signed/,
	);
	const ctx = context({ publicKey: pin }, () => assert.fail('No HTTP request expected'));
	ctx.getExecutionCancelSignal = () => AbortSignal.abort();
	await assert.rejects(request.execute.call(ctx), { name: 'AbortError' });
	ctx.getCredentials = async () => ({
		allowedHttpRequestDomains: 'domains',
		allowedDomains: 'other.example',
	});
	await assert.rejects(request.execute.call(ctx), /Allow approvals/);
});
test('outcomes bind to workflow and execution, reject wrong acknowledgement', async () => {
	for (const status of ['executed', 'failed', 'unknown']) {
		const params = {
			status,
			approvalId: 'abc',
			reasonCode: status === 'failed' ? 'demo_error' : '',
			additionalOptions: {
				externalRef: 'inv',
				reasonCode: status === 'unknown' ? 'demo_error' : 'ignored',
			},
		};
		const result = await outcome.execute.call(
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
			outcome.execute.call(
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

test('version 2 persists a pending request and verifies on resume without recreating it', async () => {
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
	ctx.getNode = () => ({ id: 'node', typeVersion: 2 });
	ctx.getCredentials = async (name) => {
		assert.equal(name, 'zlarApi');
		return { publicKey: pin };
	};
	ctx.setMetadata = (metadata) => assert.equal(metadata.resumeMode, 'reexecute');
	ctx.putExecutionToWait = async (date) => waits.push(date);
	const auth = ctx.helpers.httpRequestWithAuthentication;
	ctx.helpers.httpRequestWithAuthentication = (name, opts) => {
		assert.equal(name, 'zlarApi');
		return auth('httpBearerAuth', opts);
	};
	assert.deepEqual(await request.execute.call(ctx), [[], [], []]);
	assert.equal(waits.length, 1);
	const restored = JSON.parse(JSON.stringify(state));
	ctx.getContext = () => restored;
	const params = ctx.getNodeParameter;
	ctx.getNodeParameter = (key, i, d) => (key === 'title' ? 'changed on resume' : params(key, i, d));
	const result = await request.execute.call(ctx);
	assert.deepEqual(calls, ['POST', 'GET']);
	assert.equal(result[0][0].json.zlar.status, 'approved');
	assert.equal(restored.pendingApproval, undefined);
});

test('failed outcomes require a reason even when an optional unknown reason was set', async () => {
	const ctx = context(
		{ approvalId: 'abc', status: 'failed', additionalOptions: { reasonCode: 'timeout' } },
		() => assert.fail('Unexpected request'),
	);
	await assert.rejects(outcome.execute.call(ctx), /valid ZLAR reason code/);
});
