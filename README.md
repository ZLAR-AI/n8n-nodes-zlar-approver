<img src="credentials/zlar.png" width="56" alt="ZLAR">

# ZLAR Approver for n8n

[![Validate](https://github.com/ZLAR-AI/n8n-nodes-zlar-approver/actions/workflows/validate.yml/badge.svg)](https://github.com/ZLAR-AI/n8n-nodes-zlar-approver/actions/workflows/validate.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Pause an n8n workflow so someone can review a proposed action on their phone. **ZLAR Approver** verifies the signed decision and routes the result. Connect the action to **Approved**, then use **Report Outcome** on another instance to tell the approver what happened.

[Install](#install) · [Run the demo](demo/README.md) · [Download ZLAR Approver](https://www.zlar.ai/zlar-approver) · [Troubleshooting](#troubleshooting)

![The approved path runs from Start through ZLAR Request Approval to Record demo update and ZLAR Report Outcome. Separate branches handle refusal, expiry and action failure.](docs/images/workflow.png)

*The workflow screenshot shows the previous node design. It will be replaced after live testing.*

The green path shows a successful demo run. The person approved the text “Release notes ready for review” and n8n recorded it in the workflow output. Refusing or letting the request expire skips that step.

## Migrating to 0.3.0

**Breaking change.** The old request and report node types no longer load. Existing workflows need manual migration.

1. Export your workflows and let waiting executions finish before upgrading the host and workers. Test on a separate instance first.
2. Replace each **ZLAR Request Approval** with **ZLAR Approver → Approval → Request Approval**. Copy the title, description, details, timing and optional approver. Keep the original instance name so expressions still resolve.
3. Replace each report step with **ZLAR Approver → Execution → Report Outcome**. Copy the approval ID expression, status, reason code and external reference. Select the same **ZLAR API** credential on every instance. For older Bearer Auth setups, create a ZLAR API credential with the token and verified destination public key.
4. Reconnect Approved to the action and keep Refused and Expired or Cancelled separate. Wire the action’s success and error outputs to their respective reports. Check item linking and test every path before activation.

## Install

[`@zlar/n8n-nodes-zlar-approver`](https://www.npmjs.com/package/@zlar/n8n-nodes-zlar-approver) targets **self-hosted n8n**. The live test target is n8n 2.50.14 and Node.js 24. Verification for n8n Cloud is pending.

### From npm

For prerelease testing, build the 0.3.0 branch from source. Use these steps once 0.3.0 is published.

1. As an instance owner or admin, open **Instance settings → Community nodes → Install**.
2. Enter `@zlar/n8n-nodes-zlar-approver` including the scope. Review the package and the risks of installing community code before confirming **Install**.
3. Search the node picker for **ZLAR Approver**, then [pair your phone](#quick-start).

If you already installed the scoped package, use **Update** in the Community nodes list when a new version is available. If your instance blocks unverified packages, check with your administrator.

### Install from source

To build a local archive from a checkout, run the following commands with Git and npm.

```sh
git clone https://github.com/ZLAR-AI/n8n-nodes-zlar-approver.git
cd n8n-nodes-zlar-approver
git switch codex/consolidate-approval-node # For prerelease testing only
npm ci --ignore-scripts
npm test
npm pack
```

Install the resulting archive into your self-hosted instance's nodes directory. For a default local installation, from the same checkout, run the commands below. Substitute the actual n8n user directory if you set a custom one.

```sh
mkdir -p "$HOME/.n8n/nodes"
npm install --prefix "$HOME/.n8n/nodes" --ignore-scripts --legacy-peer-deps "$PWD/zlar-n8n-nodes-zlar-approver-0.3.0.tgz"
```

The host needs to resolve its own `n8n-workflow` peer. Install the same package on each worker, restart when idle and refresh the editor. Search the node picker for **ZLAR**. If you use a process manager, restart the service that owns the running instance.

## Quick start

1. **Get the app.** Follow the [ZLAR Approver download links](https://www.zlar.ai/zlar-approver) for your phone.
2. **Pair your phone.** Open [approvals.zlar.ai](https://approvals.zlar.ai), choose **Start pairing** and copy the **Destination public key**. Verify the key with your service operator. Scan the QR code in the app. Choose **Confirm pairing** on the site and confirm only if the fingerprints match. Keep the one-time token page open.
3. **Import the demo.** Download the raw [workflow.json](demo/workflow.json). In a new n8n workflow, choose **… → Import from File** and select it.
4. **Create a ZLAR API credential** in **ZLAR Request Approval**. Enter the token without the `Bearer` prefix and the verified destination public key. Save it, then select that same credential in **ZLAR Report Outcome** and **Report demo failure**. Leave **Approver** unset to use the paired phone.
5. **Execute the workflow.** Review the request on your phone. If you confirm, look for `zlarOutcome.status` set to `executed` in the final node. Try a second run and refuse to see the **Refused** branch.

<img src="docs/images/mobile-approval.jpeg" width="300" alt="ZLAR Approver showing the proposed internal update, its reference, time remaining, and Cancel and Confirm buttons">

See the [demo guide](demo/README.md) for [switching phones or specifying an approver](demo/README.md#change-the-approver-id-or-name) and the failure path.

## More examples

Import one of these JSON files into n8n. They use manual triggers, sample data and a local Edit Fields action. No email, payment or deployment is sent. Executing a template makes a real approval request and reports the result of the local simulation.

- [Email review](examples/email.json) displays a recipient and subject.
- [Invoice review](examples/invoice.json) displays an invoice number and amount.
- [Deployment review](examples/deployment.json) displays an environment and revision.

Select the credential on all three ZLAR steps. Execute from **Start** and review the phone. Test refusal as well as approval. Only the Approved path should record a local result.

## Node reference

### Approval → Request Approval

| Field | What to enter |
| --- | --- |
| Title and Description | Name the action and explain what will happen if approved. |
| Details | Up to eight label and value pairs. Include the exact values the next step will use. |
| Expires In (Seconds) | 15–3,600 seconds. Defaults to 600. |
| Poll Interval (Seconds) | 5–60 seconds. Defaults to 15. |
| Additional Options → Approver | Optional full pairing name. If supplied, it must match the credential. |

Each decision is bound to the original input, approval ID, idempotency key and execution metadata. The node saves pending state with n8n and schedules another check using its wait mechanism. It needs one item per invocation. Use Loop Over Items with a batch size of one for multiple inputs. No inbound webhook is needed.

Outputs are **Approved**, **Refused**, and **Expired or Cancelled**. Invalid signatures, mismatches, transport errors and local timeouts stop the workflow. Keep errors separate from the Approved branch. The output preserves the input and adds `json.zlar` with the approval ID, status, decision time, reviewed details, workflow ID and execution ID.

### Execution → Report Outcome

Report the result in the same workflow execution. The single output carries the acknowledged result. **Approval ID** defaults to `{{ $json.zlar.approvalId }}`. **Status** defaults to **Unknown**. When intervening nodes replace data, use `{{ $('ZLAR Request Approval').item.json.zlar.approvalId }}` with item linking intact. The node checks the service acknowledgement and adds `json.zlarOutcome`.

Use **Additional Options** for an external reference or an optional reason code when the status is **Unknown**. Selecting **Failed** displays a required **Reason Code** field.

| Result | When to use |
| --- | --- |
| Executed | All required effects completed. Supply an optional external reference. |
| Failed | You know the effect failed. Include a short reason code such as `invoice_rejected`. |
| Unknown | The effect is uncertain, for example after a timeout. Reconcile before reporting a final outcome. |

Avoid replaying an external action just to retry a report. An interrupted workflow can leave an approval without an execution result. A new execution has a different ID.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Question marks or disconnected nodes | Restart the running n8n service and workers after installation, then hard-refresh the editor. Look for ZLAR Approver in the picker. Migrate older workflows or import the current demo into a new workflow. |
| A report node asks for credentials | Open that node and select the same ZLAR API credential used for the request. Check the failure branch too. |
| `403 wrong_approver` | Remove **Approver** from **Additional Options** or enter the exact name assigned during pairing. |
| Credential test passes but signature verification fails | The test checks the token at `/v1/whoami`. Verify the destination public key separately with the operator. Keep the action stopped until verification succeeds. |
| Request stays pending | Check the paired phone and wait for the next poll. If the request expires, review the proposed action again before starting another run. |

## Security and privacy

The node sends the request text, details, workflow and execution identifiers, and any reported result to [approvals.zlar.ai](https://approvals.zlar.ai). Store the bearer token only in n8n credentials. Never include it in workflow JSON, screenshots or support requests.


ZLAR authenticates the workflow's success report and signs an execution receipt. It cannot independently establish that an external system executed an action. The workflow owner can bypass nodes. Enforce sensitive actions at the destination, bind the actual action to reviewed values and use idempotency at the receiving system. Limit access to credentials, execution history, approval metadata and queued data. Do not put secrets in approval details or error codes.

## Support

For pairing help or private reports, email [hello@zlar.ai](mailto:hello@zlar.ai). For reproducible bugs, [open a GitHub issue](https://github.com/ZLAR-AI/n8n-nodes-zlar-approver/issues) with your n8n version, package version and sanitized steps to reproduce.

## Development

Run `npm test`, `npm run lint` and `npm run scan`. Regenerate sanitized templates with `node scripts/examples.mjs`. See [release checks](RELEASE.md). This package is licensed under [MIT](LICENSE). The hosted service and phone app are separate products.
