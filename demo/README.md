# Approve an update from your phone

This demo sends a real request to ZLAR Approver. If you approve, n8n copies the reviewed text into its execution output and reports that step as executed. Nothing is posted or emailed.

[Install the beta](../README.md#install-the-beta) on your self-hosted n8n instance first. If you already have a paired phone and a working **ZLAR API** credential, skip to [Import and run](#import-and-run).

## Get a credential from ZLAR

1. Open [approvals.zlar.ai/join](https://approvals.zlar.ai/join) and choose **Start pairing**. If registration is closed, ask the service operator to arrange a pairing.
2. Expand **Destination public key** on the QR page. Copy the key and verify it with the operator. You'll need it to verify signed decisions.
3. Scan the QR code in ZLAR Approver. Choose **Confirm pairing** on the website to review the fingerprint. Compare it with the fingerprint on your phone. Only confirm if they match.
4. Keep the confirmation page open. It shows your assigned approver name and a one-time bearer token. Save the name for reference and put the token directly into n8n in the next step.

## Import and run

1. Download the raw [workflow.json](workflow.json). In n8n, open a new workflow, choose **… → Import from File**, and select the JSON file.
2. Open **ZLAR Request Approval**. In the credential selector, select your existing **ZLAR API** credential or create one. Enter the token alone in **Bearer Token**, without the `Bearer ` prefix. Paste the verified key into **Destination Public Key** and save. A successful connection test checks the token. The first signed decision tests the key.
3. Open **ZLAR Report Outcome** and select the **same credential**. Each node saves its selection separately. Save the workflow. Keep the token out of the workflow JSON and node parameters.
4. Choose **Execute workflow**. The request node waits while you review “Release notes ready for review” on your phone. It checks every 15 seconds for up to 10 minutes.
5. Approve and inspect the final node's output. The `update` field should contain the text you reviewed and `zlarOutcome.status` should be `executed`. Run again and refuse to check that both downstream nodes stay idle. An expired or cancelled request also stops at the request node.

## Change the approver ID or name

Open **ZLAR Request Approval → Parameters → Approver**. In the JSON this field is `parameters.approver`.

- **Use the paired phone** by leaving the field empty. This is the demo default.
- **Require a specific pairing** by entering the exact full name shown after pairing, including any dots. A mismatch returns `403 wrong_approver`.
- **Switch phones** by selecting the new phone's credential on both nodes. Clear **Approver** or update it to the new pairing's name before running again.
- **Choose a custom name** by asking the operator to create a named pairing through the [pairing console](https://approvals.zlar.ai/). Self-service assigns the name automatically. Renaming a credential in n8n changes only its local label.
