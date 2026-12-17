import { createHash, verify } from 'node:crypto';
import type { IExecuteFunctions, IDataObject } from 'n8n-workflow';

const host = 'approvals.zlar.ai';
export const credentials = [
	{ name: 'httpBearerAuth', required: true, displayOptions: { show: { '@version': [1] } } },
	{ name: 'zlarApi', required: true, displayOptions: { show: { '@version': [2] } } },
];
export const api = 'https://' + host + '/v1/approvals';
export type Metadata = { workflow_id: string; execution_id: string };
export type Input = {
	title: string;
	description: string;
	expires_at: number;
	metadata: Metadata;
	approver?: string;
	details: { label: string; value: string }[];
};
export type Expected = { input: Input; key: string; publicKey: string; id: string };
export type Response = {
	approval_id: string;
	expires_at: number;
	status: string;
	decision?: {
		result: {
			v: number;
			type: string;
			status: string;
			approval_id: string;
			idempotency_key: string;
			request_sha256: string;
			approver?: string;
			metadata: Metadata;
			decided_at: number;
			receipt?: { body: { outcome: string } };
		};
		signature: string;
	};
	execution?: IDataObject;
};

export function metadata(ctx: IExecuteFunctions): Metadata {
	const workflow_id = ctx.getWorkflow().id;
	const execution_id = ctx.getExecutionId();
	if (!workflow_id || !execution_id) throw Error('Save the workflow before requesting an approval');
	return { workflow_id: String(workflow_id), execution_id: String(execution_id) };
}

export async function call(
	ctx: IExecuteFunctions,
	index: number,
	suffix: string,
	body?: IDataObject,
	key?: string,
): Promise<Response> {
	const credential = ctx.getNode().typeVersion === 2 ? 'zlarApi' : 'httpBearerAuth';
	const creds = await ctx.getCredentials(credential, index);
	const mode = creds.allowedHttpRequestDomains;
	const allowed = String(creds.allowedDomains ?? '')
		.split(',')
		.map((s) => s.trim().toLowerCase());
	if (
		mode === 'none' ||
		(mode === 'domains' && !allowed.includes(host) && !allowed.includes('*.zlar.ai'))
	)
		throw Error('Allow approvals.zlar.ai in the selected Bearer Auth credential');
	const signal = ctx.getExecutionCancelSignal();
	signal?.throwIfAborted();
	const row = await ctx.helpers.httpRequestWithAuthentication.call(ctx, credential, {
		url: api + suffix,
		method: body ? 'POST' : 'GET',
		json: true,
		body,
		timeout: 15000,
		headers: key ? { 'Idempotency-Key': key } : {},
		disableFollowRedirect: true,
		maxRedirects: 0,
		abortSignal: signal,
	});
	signal?.throwIfAborted();
	return row;
}

export function canonical(value: unknown): string {
	if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
	if (value && typeof value === 'object')
		return (
			'{' +
			Object.keys(value)
				.sort()
				.map((k) => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k]))
				.join(',') +
			'}'
		);
	return JSON.stringify(value);
}

export function checkDecision(row: Response, expected: Expected) {
	const { input, id, key, publicKey } = expected;
	if (!/^[\w-]+$/.test(id) || !id || row.approval_id !== id || row.expires_at !== input.expires_at)
		throw Error('Approval request mismatch');
	if (row.status === 'awaiting_approval' && !row.decision) return 'pending';
	const r = row.decision?.result;
	const spki = Buffer.concat([
		Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex'),
		Buffer.from(publicKey, 'base64url'),
	]);
	if (
		!r ||
		r.v !== 1 ||
		r.type !== 'approval_result' ||
		r.approval_id !== id ||
		r.idempotency_key !== key ||
		r.request_sha256 !== createHash('sha256').update(canonical(input)).digest('hex') ||
		(input.approver && (r.approver ?? 'default') !== input.approver) ||
		canonical(r.metadata) !== canonical(input.metadata) ||
		r.status !== row.status ||
		!['approved', 'refused', 'expired', 'cancelled'].includes(r.status) ||
		(r.status === 'approved' &&
			(!Number.isSafeInteger(r.decided_at) ||
				r.decided_at >= input.expires_at ||
				r.receipt?.body.outcome !== 'committed')) ||
		!verify(
			'sha256',
			Buffer.from('ZLAR-APPROVAL-RESULT-V1\0' + canonical(r)),
			{ key: spki, format: 'der', type: 'spki', dsaEncoding: 'ieee-p1363' },
			Buffer.from(row.decision!.signature, 'base64url'),
		)
	)
		throw Error('Invalid signed approval decision');
	return r.status;
}
