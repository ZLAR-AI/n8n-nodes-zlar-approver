import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pkg = require('../package.json');
function checkLogo(file: string, icon: { light: string; dark: string }) {
	assert.deepEqual(icon, { light: 'file:zlar.png', dark: 'file:zlar.png' });
	assert.deepEqual(readFileSync(join(dirname(file), 'zlar.png')), readFileSync('credentials/zlar.png'));
}

test('n8n package entry points, themed icons and credential resolve', () => {
	const [path] = pkg.n8n.credentials;
	const creds = new (require('../' + path).ZlarApi)();
	assert.equal(creds.name, 'zlarApi');
	checkLogo(path, creds.icon);
	assert.equal(creds.test.request.url, '/v1/whoami');
	assert.deepEqual(pkg.n8n.nodes, ['dist/nodes/ZlarApprover/ZlarApprover.node.js']);
	const file = pkg.n8n.nodes[0];
	const { description } = new (require('../' + file).ZlarApprover)();
	checkLogo(file, description.icon);
	assert.deepEqual(description.credentials, [{ name: 'zlarApi', required: true }]);
	assert.equal(creds.authenticate.properties.headers.Authorization, '=Bearer {{$credentials.token}}');
});
const { Workflow, NodeHelpers, Expression } = require('n8n-workflow');
Expression.registerLegacyEvaluator(require('@n8n/tournament').Tournament);
const nodeType = new (require('../' + pkg.n8n.nodes[0]).ZlarApprover)();
for (const file of ['demo/workflow', 'examples/email', 'examples/invoice', 'examples/deployment']) {
	test(file + ' routes every decision and both action outcomes', () => {
		const w = JSON.parse(readFileSync(file + '.json', 'utf8'));
		const demo = file === 'demo/workflow';
		const [start, request, action, ok, fail] = w.nodes;
		const [stop, refused, expired] = demo ? w.nodes.slice(5) : [w.nodes[7], w.nodes[5], w.nodes[6]];
		const workflow = new Workflow({
			nodes: [request, ok, fail],
			connections: {},
			active: false,
			nodeTypes: { getByNameAndVersion: () => nodeType },
		});
		for (const n of [request, ok, fail]) {
			const resolved = workflow.getNode(n.name);
			const outputs = NodeHelpers.getNodeOutputs(workflow, resolved, nodeType.description);
			assert.deepEqual(
				outputs,
				n === request
					? ['Approved', 'Refused', 'Expired or Cancelled'].map((displayName) => ({
							type: 'main',
							displayName,
						}))
					: ['main'],
			);
			assert.equal(n.parameters.resource, n === request ? 'approval' : 'execution');
			assert.equal(n.parameters.operation, n === request ? 'requestApproval' : 'reportOutcome');
			assert.equal(resolved.parameters.status, n === request ? undefined : n.parameters.status);
			assert.equal(resolved.parameters.title, n === request ? n.parameters.title : undefined);
			assert.equal(resolved.parameters.reasonCode, n === fail ? fail.parameters.reasonCode : undefined);
		}
		assert.equal(w.nodes.length, 8);
		assert.equal(start.type, 'n8n-nodes-base.manualTrigger');
		assert.equal(request.type, pkg.name + '.zlarApprover');
		if (demo) assert.deepEqual(request.parameters.additionalOptions, {});
		assert.equal(request.parameters.publicKey, undefined);
		assert.equal(action.type, 'n8n-nodes-base.set');
		assert.equal(action.onError, 'continueErrorOutput');
		assert.equal(action.parameters.includeOtherFields, true);
		assert.equal(
			action.parameters.assignments.assignments[0].value,
			demo ? '={{ $json.zlar.details[0].value }}' : '={{ JSON.stringify($json.zlar.details) }}',
		);
		assert.equal(ok.parameters.status, 'executed');
		assert.equal(fail.parameters.status, 'failed');
		assert.equal(fail.parameters.reasonCode, demo ? 'demo_update_failed' : 'simulation_failed');
		assert.equal(stop.type, 'n8n-nodes-base.stopAndError');
		for (const n of [refused, expired]) assert.equal(n.type, 'n8n-nodes-base.noOp');
		for (const n of [ok, fail]) {
			assert.equal(n.type, pkg.name + '.zlarApprover');
			assert.equal(
				n.parameters.approvalId,
				"={{ $('" + request.name + "').item.json.zlar.approvalId }}",
			);
		}
		for (const n of [request, ok, fail]) {
			assert.equal(n.typeVersion, 1);
			assert.equal(n.credentials, undefined);
		}
		const edge = (n) => [{ node: n.name, type: 'main', index: 0 }];
		assert.deepEqual(w.connections, {
			[start.name]: { main: [edge(request)] },
			[request.name]: { main: [edge(action), edge(refused), edge(expired)] },
			[action.name]: { main: [edge(ok), edge(fail)] },
			[fail.name]: { main: [edge(stop)] },
		});
	});
}
