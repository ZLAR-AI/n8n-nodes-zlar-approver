import { copyFileSync } from 'node:fs';
for (const dir of ['credentials', 'nodes/ZlarRequestApproval', 'nodes/ZlarReportOutcome']) {
	for (const name of ['zlar.svg', 'zlar-dark.svg'])
		copyFileSync(dir + '/' + name, 'dist/' + dir + '/' + name);
}
