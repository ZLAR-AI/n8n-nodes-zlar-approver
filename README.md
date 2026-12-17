# n8n-nodes-zlar-approver

Private to ZLAR Inc. This TypeScript package has two node types. The runtime uses Node built-ins and n8n's HTTP helper. It targets the generic service at `https://approvals.zlar.ai`. Both nodes use n8n's Bearer Auth credential. Keep the token there and restrict it to that hostname.

## Install locally

Tested with Node 24 and a local n8n 2.50.14 installation. From this directory, build and install into the nodes folder under the running instance's user directory. The example uses the [demo launcher's](../n8n/start.command) location.

```sh
npm ci
npm test
npm install --prefix "$HOME/.local/share/zlar-n8n/data/.n8n/nodes" \
  --legacy-peer-deps --install-links --ignore-scripts "$PWD"
```

Restart n8n when idle and reload the editor. For another installation, use its own nodes directory. This is a private local installation. No npm publication or n8n verification is implied.

## ZLAR Request Approval

Supply a trusted destination public key from the pairing console, the title, description and up to eight labeled values. Leave Approver blank to use the credential's phone. Each item gets a request bound to its workflow, execution, node, run and item index. Items are processed sequentially. Use a single item per execution for timely reporting. The node polls while the execution remains active. Set the workflow timeout above the approval window plus the remaining actions. A process restart can interrupt the wait.

A verified response routes to Approved, Refused, or Expired or Cancelled. A missing or invalid signature, request mismatch, network error or local timeout stops execution. Keep the request node's error behavior set to stop. The node preserves item data and places the approval ID, decision status, workflow and execution IDs, decision time and reviewed details under `json.zlar`.

## ZLAR Report Outcome

Use the same credential in the same execution. If intervening nodes replace input fields, use `{{ $('ZLAR Request Approval').item.json.zlar.approvalId }}` with item linking intact. Report Executed after all required actions succeed, Failed with a reason code for a definitive failure, or Unknown for ambiguous results. An external reference is optional. Protect sensitive details in execution history. The node checks the service acknowledgement and adds `json.zlarOutcome`.

Reporting success causes the generic service to sign an execution receipt based on the workflow's assertion. Workflow editors can change or bypass these nodes. Enforce sensitive actions at the actual destination. A stopped execution that never reaches reporting leaves the outcome pending. Avoid replaying business actions to retry a lost acknowledgement.
