import { NodeConnectionTypes } from 'n8n-workflow';
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { call, credentials, metadata } from '../approval';

export class ZlarReportOutcome implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZLAR Report Outcome',
		name: 'zlarReportOutcome',
		group: ['transform'],
		version: [1, 2],
		icon: { light: 'file:zlar.png', dark: 'file:zlar.png' },
		usableAsTool: undefined,
		subtitle: '={{$parameter["status"]}}',
		description: 'Report the result of an approved action to approvals.zlar.ai',
		defaults: { name: 'ZLAR Report Outcome' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials,
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Report Outcome', value: 'reportOutcome', action: 'Report outcome' }],
				default: 'reportOutcome',
			},
			{
				displayName: 'Approval ID',
				name: 'approvalId',
				type: 'string',
				required: true,
				default: '={{ $json.zlar.approvalId }}',
				description: 'Use the approval ID from ZLAR Request Approval in this workflow execution',
			},
			{
				displayName: 'Status',
				name: 'status',
				required: true,
				type: 'options',
				default: 'unknown',
				options: [
					{ name: 'Executed', value: 'executed' },
					{ name: 'Failed', value: 'failed' },
					{ name: 'Unknown', value: 'unknown' },
				],
			},
			{
				displayName: 'Reason Code',
				name: 'reasonCode',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { status: ['failed'] } },
				description: 'Use a short failure code without spaces or private details',
			},
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{ displayName: 'External Reference', name: 'externalRef', type: 'string', default: '' },
					{
						displayName: 'Reason Code',
						name: 'reasonCode',
						type: 'string',
						default: '',
						displayOptions: { show: { '/status': ['unknown'] } },
						description: 'Short code explaining why execution is uncertain',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions) {
		const output: INodeExecutionData[] = [];
		const meta = metadata(this);
		for (const [i, item] of this.getInputData().entries()) {
			const text = (name: string) => String(this.getNodeParameter(name, i, '')).trim();
			const id = text('approvalId');
			const status = text('status');
			const options = this.getNodeParameter('additionalOptions', i, {}) as {
				externalRef?: string;
				reasonCode?: string;
			};
			const ref = String(options.externalRef ?? '').trim();
			const reason =
				status === 'failed'
					? text('reasonCode')
					: status === 'unknown'
						? String(options.reasonCode ?? '').trim()
						: '';
			if (!/^[\w-]+$/.test(id) || !['executed', 'failed', 'unknown'].includes(status))
				throw Error('Invalid approval ID or outcome');
			if ((status === 'failed' || reason) && !/^[a-zA-Z0-9_.:-]{1,80}$/.test(reason))
				throw Error('Supply a valid ZLAR reason code');
			const body = {
				...meta,
				status,
				...(ref ? { external_ref: ref } : {}),
				...(reason ? { reason_code: reason } : {}),
			};
			const row = await call(this, i, '/' + id + '/outcome', body);
			const report = row.execution;
			if (
				row.approval_id !== id ||
				row.status !== 'approved' ||
				report?.source !== 'workflow' ||
				Object.entries(body).some(([k, v]) => report[k] !== v)
			)
				throw Error('Unexpected ZLAR execution report');
			output.push({
				...item,
				json: { ...item.json, zlarOutcome: { approvalId: id, ...report } },
				pairedItem: { item: i },
			});
		}
		return [output];
	}
}
