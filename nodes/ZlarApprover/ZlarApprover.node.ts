import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type { IExecuteFunctions, INodeProperties, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { approvalFields, requestApproval } from './requestApproval';
import { executionFields, reportOutcome } from './reportOutcome';

function fields(properties: INodeProperties[], resource: string, operation: string): INodeProperties[] {
	return properties.map((property) => ({
		...property,
		displayOptions: {
			show: { resource: [resource], operation: [operation], ...property.displayOptions?.show },
		},
	}));
}

export class ZlarApprover implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZLAR Approver',
		name: 'zlarApprover',
		group: ['transform'],
		version: 1,
		icon: { light: 'file:zlar.png', dark: 'file:zlar.png' },
		usableAsTool: undefined,
		subtitle: '={{$parameter["resource"] === "approval" ? "Request Approval" : "Report Outcome"}}',
		description: 'Request a signed phone approval or report an execution outcome to ZLAR',
		defaults: { name: 'ZLAR Approver' },
		inputs: [NodeConnectionTypes.Main],
		outputs: `={{$parameter.resource === "execution" ? ["main"] : [
			{ type: "main", displayName: "Approved" },
			{ type: "main", displayName: "Refused" },
			{ type: "main", displayName: "Expired or Cancelled" }
		]}}`,
		credentials: [{ name: 'zlarApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Approval', value: 'approval' },
					{ name: 'Execution', value: 'execution' },
				],
				default: 'approval',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['approval'] } },
				options: [{ name: 'Request Approval', value: 'requestApproval', action: 'Request approval' }],
				default: 'requestApproval',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['execution'] } },
				options: [{ name: 'Report Outcome', value: 'reportOutcome', action: 'Report outcome' }],
				default: 'reportOutcome',
			},
			...fields(approvalFields, 'approval', 'requestApproval'),
			...fields(executionFields, 'execution', 'reportOutcome'),
		],
	};
	async execute(this: IExecuteFunctions) {
		const resource = this.getNodeParameter('resource', 0);
		const operation = this.getNodeParameter('operation', 0);
		if (resource === 'approval' && operation === 'requestApproval') return requestApproval.call(this);
		if (resource === 'execution' && operation === 'reportOutcome') return reportOutcome.call(this);
		throw new NodeOperationError(this.getNode(), 'Select a valid ZLAR resource and operation');
	}
}
