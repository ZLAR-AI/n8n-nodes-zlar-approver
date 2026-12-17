import { readFileSync, writeFileSync } from 'node:fs';

const { name: packageName } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const templates = [
	['email', 'Review email', 'Recipient', 'recipient@example.com', 'Subject', 'Quarterly update'],
	['invoice', 'Review invoice', 'Invoice', 'INV-019', 'Amount', 'USD 125.00'],
	['deployment', 'Review deployment', 'Environment', 'Staging', 'Revision', 'demo-12'],
];
for (const [file, title, label, value, otherLabel, otherValue] of templates) {
	const nodes = [];
	const connections = {};
	function add(name, type, x, y, parameters = {}, typeVersion = 1) {
		nodes.push({
			id: '60f69423-6ad2-4be2-a79f-200b39854d0' + nodes.length,
			name,
			type,
			position: [x, y],
			parameters,
			typeVersion,
		});
		return name;
	}
	function link(name, ...targets) {
		connections[name] = { main: targets.map((node) => [{ node, type: 'main', index: 0 }]) };
	}
	const start = add('Start', 'n8n-nodes-base.manualTrigger', 0, 0);
	const request = add(
		'ZLAR Request Approval',
		packageName + '.zlarRequestApproval',
		240,
		0,
		{
			operation: 'requestApproval',
			title,
			description: 'Simulation only. Record this decision in the workflow output.',
			details: {
				rows: [
					{ label, value },
					{ label: otherLabel, value: otherValue },
				],
			},
			expiresIn: 600,
			pollSeconds: 15,
		},
		2,
	);
	const action = add(
		'Record simulated ' + file + ' action',
		'n8n-nodes-base.set',
		500,
		-100,
		{
			assignments: {
				assignments: [
					{
						id: 'e42bc01e-6114-420f-8d43-0c5c33aaf563',
						name: 'reviewedDetails',
						type: 'string',
						value: '={{ JSON.stringify($json.zlar.details) }}',
					},
				],
			},
			includeOtherFields: true,
			options: {},
		},
		3.4,
	);
	nodes.at(-1).onError = 'continueErrorOutput';
	const report = (name, y, status, reasonCode) =>
		add(
			name,
			packageName + '.zlarReportOutcome',
			780,
			y,
			{
				operation: 'reportOutcome',
				approvalId: "={{ $('ZLAR Request Approval').item.json.zlar.approvalId }}",
				status,
				reasonCode,
			},
			2,
		);
	const success = report('Report success', -200, 'executed');
	const failure = report('Report local failure', 0, 'failed', 'simulation_failed');
	link(start, request);
	link(
		request,
		action,
		add('Refused', 'n8n-nodes-base.noOp', 500, 120),
		add('Expired or cancelled', 'n8n-nodes-base.noOp', 500, 320),
	);
	link(action, success, failure);
	link(
		failure,
		add('Stop after failure', 'n8n-nodes-base.stopAndError', 1030, 0, {
			errorMessage: 'The local simulation failed.',
		}),
	);
	writeFileSync(
		'examples/' + file + '.json',
		JSON.stringify(
			{ name: 'ZLAR • ' + title, nodes, connections, settings: { executionOrder: 'v1' }, active: false },
			null,
			2,
		) + '\n',
	);
}
