import type {
	ICredentialType,
	INodeProperties,
	IAuthenticateGeneric,
	ICredentialTestRequest,
} from 'n8n-workflow';

export class ZlarApi implements ICredentialType {
	name = 'zlarApi';
	displayName = 'ZLAR API';
	icon = { light: 'file:zlar.svg', dark: 'file:zlar-dark.svg' } as const;
	documentationUrl = 'https://github.com/ZLAR-AI/n8n-nodes-zlar-approver#pair-a-phone';
	properties: INodeProperties[] = [
		{
			displayName:
				'Pair your phone at approvals.zlar.ai, confirm the fingerprint and save the token and public key below.',
			name: 'pairingNotice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'Bearer Token',
			name: 'token',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
		},
		{
			displayName: 'Destination Public Key',
			name: 'publicKey',
			type: 'string',
			required: true,
			default: '',
			description: 'The P-256 public key displayed by your trusted ZLAR pairing console',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.token}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://approvals.zlar.ai', url: '/v1/whoami', method: 'GET' },
	};
}
