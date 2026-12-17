import { copyFileSync, rmSync } from 'node:fs';
for (const dir of ['credentials', 'nodes/ZlarRequestApproval', 'nodes/ZlarReportOutcome']) {
	copyFileSync(dir + '/zlar.png', 'dist/' + dir + '/zlar.png');
	// Remove obsolete artwork from incremental builds before packing.
	for (const name of ['zlar.svg', 'zlar-dark.svg'])
		rmSync('dist/' + dir + '/' + name, { force: true });
}
