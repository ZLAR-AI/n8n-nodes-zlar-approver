# Approve an update from your phone

This demo sends a real request to ZLAR Approver. If you approve, n8n copies the reviewed text into its execution output and reports that step as executed. Nothing is posted or emailed.

[Download ZLAR Approver](https://www.zlar.ai/zlar-approver) on your phone and [install ZLAR Approver](../README.md#install) on your self-hosted n8n instance first. If you already have a paired phone and a working credential, skip to [Import and run](#import-and-run).

## Get a credential from ZLAR

1. Open [approvals.zlar.ai](https://approvals.zlar.ai) and choose **Start pairing**. If registration is closed, ask the service operator to arrange a pairing.
2. Expand **Destination public key** on the QR page. Copy the key and verify it with the operator. You'll need it to verify signed decisions.
3. Scan the QR code in ZLAR Approver. Choose **Confirm pairing** on the website to review the fingerprint. Compare it with the fingerprint on your phone. Only confirm if they match.
4. Keep the confirmation page open. It shows your assigned approver name and a one-time bearer token. Save the name for reference and put the token directly into n8n in the next step.

## Import and run

1. Download the raw [workflow.json](workflow.json) for package 0.3.0. In n8n, open a new workflow, choose **… → Import from File**, and select the JSON file.
2. Open **ZLAR Request Approval**. Select or create a **ZLAR API** credential. Enter the token alone in **Bearer Token**, without the `Bearer` prefix. Paste the verified key into **Destination Public Key** and save.
3. Select the **same credential** on **ZLAR Report Outcome** and **Report demo failure**. Each step saves its selection separately. Save the workflow. Keep the token out of the workflow JSON and node parameters.
4. Choose **Execute workflow**. The request node waits while you review “Release notes ready for review” on your phone. It checks every 15 seconds for up to 10 minutes.
5. Approve and inspect the final node's output. The `update` field should contain the text you reviewed and `zlarOutcome.status` should be `executed`. Run again and refuse to see the **Refused** branch. An expired or cancelled request goes to **Expired or cancelled**. Neither path records an update or reports execution.

If **Record demo update** errors, **Report demo failure** sends `failed` with reason `demo_update_failed`. **Demo update failed** then stops the run with an error.

## Change the approver ID or name

Open **ZLAR Request Approval → Parameters → Additional Options → Add Option → Approver**. In the JSON this field is `parameters.additionalOptions.approver`.

- **Use the paired phone** by leaving the field empty. This is the demo default.
- **Require a specific pairing** by entering the exact full name shown after pairing, including any dots. A mismatch returns `403 wrong_approver`.
- **Switch phones** by selecting the new phone's credential on all three ZLAR steps. Clear **Approver** or update it to the new pairing's name before running again.
- **Choose a custom name** by asking the operator to create a named pairing through the [pairing console](https://approvals.zlar.ai/). Self-service assigns the name automatically. Renaming a credential in n8n changes only its local label.

## Earlier installations

Version 0.3.0 removes both previous node types. Import the new demo on a fresh canvas and reselect your credential on all three **ZLAR Approver** instances. The request uses **Approval → Request Approval**. Both reports use **Execution → Report Outcome**. The canvas names are unchanged to preserve approval ID expressions. For custom workflows, follow the [migration guide](../README.md#migrating-to-030).

## Need help?

See [troubleshooting](../README.md#troubleshooting) or email [hello@zlar.ai](mailto:hello@zlar.ai). Keep tokens and pairing QR codes private.
