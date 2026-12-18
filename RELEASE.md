# Release checklist for 0.3.0

This release removes both legacy node types. Follow the [migration guide](README.md#migrating-to-030) and drain pending runs before upgrading.

- Run `npm ci --ignore-scripts`, `npm test`, `npm run lint`, `npm run scan`, `node scripts/examples.mjs && git diff --exit-code -- examples` and `npm pack --dry-run`. Confirm one registered action node, one credential and no legacy templates.
- Install the archive in a test instance. Verify the picker, operation-specific fields and three approval outputs versus one report output. Import the eight-node demo and check all seven connections. Test both reports with the same credential and verify the approval ID after the action.
- Replace `docs/images/workflow.png` after live testing. Retain the mobile screenshot if the phone UI still matches.
- In the verification submission, describe the signed ZLAR API decisions and execution acknowledgements. Include the migration notes and confirm the service-domain contact, npm scope, public repository and provenance.

1. Review only this repository for public distribution, including history, license, contact details, example data, PNG branding and documentation. Obtain approval for public access and distribution. Keep private service code and live configuration out of this package.
2. Run the validation workflow. Check the npm archive contents. Exercise each template against a dedicated test account, including refusal, cancellation, malformed credentials, network interruption, restarting a worker while waiting, expiry and reporting an uncertain action.
3. Verify that the hosted service supports the intended signup volume, grant renewal, revocation, request limits, abuse controls and retention policy. Confirm the onboarding instructions with a new user.
4. After approval, use a public ZLAR organization repository and a reviewed version commit with package.json private set to false. Confirm the npm package name `@zlar/n8n-nodes-zlar-approver`, owner and maintainer identity. Confirm the existing npm trusted publisher for ZLAR-AI/n8n-nodes-zlar-approver and release.yml, with a protected npm environment.
5. Manually run Publish to npm on main with the exact release version. The workflow requires a public repository, a release-enabled package and an explicit matching release version. It uses GitHub Actions OIDC and npm provenance. No token belongs in this repository.
6. Verify the published archive and provenance with the [n8n scanner](https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines/). Submit through the [Creator Portal](https://creators.n8n.io/nodes). Request official recognition and link the package from ZLAR documentation after approval. A passing local scan does not establish marketplace acceptance.
