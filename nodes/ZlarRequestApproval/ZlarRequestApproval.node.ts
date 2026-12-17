import { NodeConnectionTypes } from 'n8n-workflow';
import { createHash } from 'node:crypto';
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { call, checkDecision, credentials, metadata, type Input, type Expected } from '../approval';

export class ZlarRequestApproval implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZLAR Request Approval',
		name: 'zlarRequestApproval',
		group: ['transform'],
		version: [1, 2],
		icon: { light: 'file:zlar.png', dark: 'file:zlar.png' },
		usableAsTool: undefined,
		subtitle: '={{$parameter["title"]}}',
		description: 'Wait for a verified decision from a paired phone at approvals.zlar.ai',
		defaults: { name: 'ZLAR Request Approval' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main, NodeConnectionTypes.Main, NodeConnectionTypes.Main],
		outputNames: ['Approved', 'Refused', 'Expired or Cancelled'],
		credentials,
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Request Approval', value: 'requestApproval', action: 'Request approval' }],
				default: 'requestApproval',
			},
			{
				displayName: 'Destination Public Key',
				name: 'publicKey',
				displayOptions: { show: { '@version': [1] } },
				type: 'string',
				default: '',
				required: true,
				description: 'Pinned P-256 public key from the ZLAR pairing console',
			},
			{ displayName: 'Title', name: 'title', type: 'string', default: '', required: true },
			{ displayName: 'Description', name: 'description', type: 'string', default: '', required: true },
			{
				displayName: 'Details',
				name: 'details',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				default: {},
				placeholder: 'Add Detail',
				options: [
					{
						displayName: 'Detail',
						name: 'rows',
						values: [
							{ displayName: 'Label', name: 'label', type: 'string', default: '' },
							{ displayName: 'Value', name: 'value', type: 'string', default: '' },
						],
					},
				],
			},
			{
				displayName: 'Expires In (Seconds)',
				name: 'expiresIn',
				required: true,
				type: 'number',
				default: 600,
				typeOptions: { minValue: 15, maxValue: 3600 },
			},
			{
				displayName: 'Poll Interval (Seconds)',
				name: 'pollSeconds',
				required: true,
				type: 'number',
				default: 15,
				typeOptions: { minValue: 5, maxValue: 60 },
			},
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Approver',
						name: 'approver',
						type: 'string',
						default: '',
						description: 'Leave empty to use the phone paired with this credential',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions) {
		const outputs: INodeExecutionData[][] = [[], [], []];
		const meta = metadata(this);
		const items = this.getInputData();
		const durable = this.getNode().typeVersion === 2;
		if (durable && items.length !== 1)
			throw Error('Use Loop Over Items with a batch size of one for phone approvals');
		for (const [i, item] of items.entries()) {
			const text = (name: string) => String(this.getNodeParameter(name, i, ''));
			const publicKey = durable
				? String((await this.getCredentials('zlarApi', i)).publicKey ?? '').trim()
				: text('publicKey').trim();
			if (!/^[\w-]{87}$/.test(publicKey)) throw Error('Set the pinned ZLAR destination public key');
			const options = this.getNodeParameter('additionalOptions', i, {}) as { approver?: string };
			const approver = String(options.approver ?? '').trim();
			const ttl = Number(this.getNodeParameter('expiresIn', i, 600));
			const interval = Number(this.getNodeParameter('pollSeconds', i, 15));
			if (
				!Number.isInteger(ttl) ||
				ttl < 15 ||
				ttl > 3600 ||
				!Number.isInteger(interval) ||
				interval < 5 ||
				interval > 60
			)
				throw Error('Invalid ZLAR expiration or polling interval');
			const details = this.getNodeParameter('details', i, {}) as { rows?: Input['details'] };
			const run = this.getWorkflowDataProxy(i).$runIndex;
			const key = createHash('sha256')
				.update(JSON.stringify([meta, this.getNode().id, run, i]))
				.digest('hex');
			// Keep the original deadline on retries so the idempotency key binds identical input.
			const state = this.getContext('node');
			const expires = Number(state[key] ?? Math.floor(Date.now() / 1000) + ttl);
			state[key] = expires;
			const input: Input = {
				title: text('title'),
				description: text('description'),
				expires_at: expires,
				details: (details.rows ?? []).map(({ label, value }) => ({
					label: String(label),
					value: String(value),
				})),
				metadata: meta,
				...(approver ? { approver } : {}),
			};
			// Resume against the original payload. Expressions may have changed during the wait.
			const saved = durable ? (state.pendingApproval as unknown as Expected | undefined) : undefined;
			if (saved && (saved.key !== key || saved.publicKey !== publicKey || !/^[\w-]+$/.test(saved.id)))
				throw Error('The resumed execution does not match the pending ZLAR approval');
			let row = saved ? await call(this, i, '/' + saved.id) : await call(this, i, '', input, key);
			const id = row.approval_id;
			const expected = saved ?? { id, input, key, publicKey };
			let status = checkDecision(row, expected);
			while (status === 'pending') {
				const remaining = (expected.input.expires_at + 30) * 1000 - Date.now();
				if (remaining <= 0) throw Error('ZLAR timed out without a signed decision');
				const wake = new Date(Date.now() + Math.min(remaining, interval * 1000));
				if (durable) {
					state.pendingApproval = { ...expected };
					this.setMetadata({ resumeMode: 'reexecute' });
					await this.putExecutionToWait(wake);
					return outputs;
				}
				await this.putExecutionToWait(wake, { acceptsResumeRequest: false });
				row = await call(this, i, '/' + id);
				status = checkDecision(row, expected);
			}
			delete state.pendingApproval;
			const zlar = {
				approvalId: id,
				workflowId: meta.workflow_id,
				executionId: meta.execution_id,
				status,
				decidedAt: row.decision!.result.decided_at,
				details: expected.input.details,
			};
			outputs[status === 'approved' ? 0 : status === 'refused' ? 1 : 2].push({
				...item,
				json: { ...item.json, zlar },
				pairedItem: { item: i },
			});
		}
		return outputs;
	}
}
