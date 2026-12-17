# ZLAR Approver for n8n

Ask someone to review an action on their phone. Continue only after verifying their signed decision, then tell ZLAR what happened.

This private beta contains two nodes for the hosted service at [approvals.zlar.ai](https://approvals.zlar.ai). It targets self-hosted n8n 2.50.14 with Node.js 24. The package is not published or verified for n8n Cloud.

[Run the phone approval demo](demo/README.md) to pair a phone, configure all three ZLAR steps and try a sample workflow.

## Install the beta

From an authorized checkout, run the following commands on a machine with Node.js 24 and npm.

```sh
npm ci --ignore-scripts
npm test
npm pack
```

Install the resulting archive into your self-hosted instance's nodes directory. For a default local installation, from the same checkout, run the commands below. Substitute the actual n8n user directory if you set a custom one.

```sh
mkdir -p "$HOME/.n8n/nodes"
npm install --prefix "$HOME/.n8n/nodes" --ignore-scripts --legacy-peer-deps "$PWD/n8n-nodes-zlar-approver-0.2.0-beta.1.tgz"
```

The host needs to resolve its own `n8n-workflow` peer. Install the same package on each worker, restart when idle and refresh the editor. Search the node picker for **ZLAR**. The registry Install button cannot find a private beta.

## Pair a phone

1. Open [self-service pairing](https://approvals.zlar.ai/join) if enabled, or ask the operator for access to the pairing console. Scan the QR code with ZLAR Approver. Compare the fingerprints before confirming.
2. Create a **ZLAR API** credential in n8n. Save the one-time bearer token in the credential and enter the trusted destination public key. The connection test checks the token against `GET /v1/whoami`. Decision verification uses the pinned key. Verify that key with the operator.
3. Select the same credential on **each** ZLAR step, including failure branches. Save and reopen the workflow to confirm the selections. Leave Approver unset under **Additional Options** to use the credential's phone. Never paste the token into node parameters, workflow exports or issue reports.

Version 1 workflows still use Bearer Auth and the request node's public key field. To try version 2, duplicate a workflow and replace both node types, including error branches. Configure the new credential and check all expressions referring to the request node.

## Try a workflow

Import one of these JSON files into n8n. They use manual triggers, sample data and a local Edit Fields action. No email, payment or deployment is sent. Executing a template makes a real approval request and reports the result of the local simulation.

- [Email review](examples/email.json) displays a recipient and subject.
- [Invoice review](examples/invoice.json) displays an invoice number and amount.
- [Deployment review](examples/deployment.json) displays an environment and revision.

Select the credential on all three ZLAR steps. Execute from **Start** and review the phone. Test refusal as well as approval. Only the Approved path should record a local result.

### ZLAR Request Approval

Set a title, description and up to eight labeled details. Show the values the person is deciding on. Set a lifetime between 15 and 3,600 seconds and a poll interval between 5 and 60 seconds. Each decision is bound to the original input, approval ID, idempotency key and execution metadata. Version 2 saves pending state with n8n and schedules another check using its wait mechanism. It needs one item per invocation. Use Loop Over Items with a batch size of one for multiple inputs. No inbound webhook is needed.

Outputs are **Approved**, **Refused**, and **Expired or Cancelled**. Invalid signatures, mismatches, transport errors and local timeouts stop the workflow. Keep errors separate from the Approved branch. The output preserves the input and adds `json.zlar` with the approval ID, status, decision time, reviewed details, workflow ID and execution ID.

### ZLAR Report Outcome

Use the same workflow execution. When intervening nodes replace data, use `{{ $('ZLAR Request Approval').item.json.zlar.approvalId }}` with item linking intact. The node checks the service acknowledgement and adds `json.zlarOutcome`.

Use **Additional Options** for an external reference or an optional reason code when the status is **Unknown**. Selecting **Failed** displays a required **Reason Code** field.

| Result | When to use |
| --- | --- |
| Executed | All required effects completed. Supply an optional external reference. |
| Failed | You know the effect failed. Include a short reason code such as `invoice_rejected`. |
| Unknown | The effect is uncertain, for example after a timeout. Reconcile before reporting a final outcome. |

Avoid replaying an external action just to retry a report. An interrupted workflow can leave an approval without an execution result. A new execution has a different ID.

## Trust and privacy

ZLAR authenticates the workflow's success report and signs an execution receipt. It cannot independently establish that an external system executed an action. The workflow owner can bypass nodes. Enforce sensitive actions at the destination, bind the actual action to reviewed values and use idempotency at the receiving system. Limit access to credentials, execution history, approval metadata and queued data. Do not put secrets in approval details or error codes.

## Development

Run `npm test`, `npm run lint` and `npm run scan`. Regenerate sanitized templates with `node scripts/examples.mjs`. See [release checks](RELEASE.md). This package is licensed under [MIT](LICENSE). The hosted service and phone app are separate products.
