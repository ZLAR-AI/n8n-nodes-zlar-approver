import { copyFileSync } from 'node:fs';
for (const dir of ['credentials', 'nodes/ZlarApprover']) {
	copyFileSync(dir + '/zlar.png', 'dist/' + dir + '/zlar.png');
}
