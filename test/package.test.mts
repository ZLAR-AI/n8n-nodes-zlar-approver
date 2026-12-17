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

test('n8n package entry points, themed icons and credential versions resolve', () => {
	const [path] = pkg.n8n.credentials;
	const creds = new (require('../' + path).ZlarApi)();
	assert.equal(creds.name, 'zlarApi');
	checkLogo(path, creds.icon);
	assert.equal(creds.test.request.url, '/v1/whoami');
	for (const file of pkg.n8n.nodes) {
		const [Node] = Object.values(require('../' + file));
		const { description } = new Node();
		checkLogo(file, description.icon);
		for (const [v, name] of [
			[1, 'httpBearerAuth'],
			[2, 'zlarApi'],
		]) {
			const selected = description.credentials.filter((c) =>
				c.displayOptions.show['@version'].includes(v),
			);
			assert.deepEqual(
				selected.map((c) => c.name),
				[name],
			);
		}
	}
});
for (const file of ['email', 'invoice', 'deployment']) {
	test(file + ' example binds the action to approval and handles failure', () => {
		const w = JSON.parse(readFileSync('examples/' + file + '.json', 'utf8'));
		const get = (name) => w.nodes.find((n) => n.name === name);
		const targets = (name) => w.connections[name].main.map((a) => get(a[0].node));
		const [request] = targets('Start');
		assert.equal(request.type, pkg.name + '.zlarRequestApproval');
		const [action, no, expired] = targets(request.name);
		assert.equal(action.type, 'n8n-nodes-base.set');
		assert.equal(action.onError, 'continueErrorOutput');
		assert.equal(w.connections[no.name], undefined);
		assert.equal(w.connections[expired.name], undefined);
		const reports = targets(action.name);
		assert.deepEqual(
			reports.map((r) => r.parameters.status),
			['executed', 'failed'],
		);
		for (const n of [request, ...reports]) {
			assert.equal(n.typeVersion, 2);
			assert.equal(n.credentials, undefined);
		}
		for (const n of reports) assert.equal(n.type, pkg.name + '.zlarReportOutcome');
	});
}

for (const version of [1, 2]) {
	const packageName = version === 1 ? 'n8n-nodes-zlar-approver' : pkg.name;
	test('demo v' + version + ' routes every decision and both action outcomes', () => {
		const file = version === 1 ? 'workflow-v1.json' : 'workflow.json';
		const w = JSON.parse(readFileSync('demo/' + file, 'utf8'));
		const [start, request, action, ok, fail, stop, refused, expired] = w.nodes;
		assert.equal(w.nodes.length, 8);
		assert.equal(start.type, 'n8n-nodes-base.manualTrigger');
		assert.equal(request.type, packageName + '.zlarRequestApproval');
		assert.deepEqual(request.parameters.additionalOptions, {});
		assert.equal(request.parameters.publicKey, version === 1 ? '' : undefined);
		assert.equal(action.type, 'n8n-nodes-base.set');
		assert.equal(action.onError, 'continueErrorOutput');
		assert.equal(action.parameters.includeOtherFields, true);
		assert.equal(
			action.parameters.assignments.assignments[0].value,
			'={{ $json.zlar.details[0].value }}',
		);
		assert.equal(ok.parameters.status, 'executed');
		assert.equal(fail.parameters.status, 'failed');
		assert.equal(fail.parameters.reasonCode, 'demo_update_failed');
		assert.equal(stop.type, 'n8n-nodes-base.stopAndError');
		for (const n of [refused, expired]) assert.equal(n.type, 'n8n-nodes-base.noOp');
		for (const n of [ok, fail]) {
			assert.equal(n.type, packageName + '.zlarReportOutcome');
			assert.equal(
				n.parameters.approvalId,
				"={{ $('" + request.name + "').item.json.zlar.approvalId }}",
			);
		}
		for (const n of [request, ok, fail]) {
			assert.equal(n.typeVersion, version);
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
