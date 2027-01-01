# Operational User Guide — Al-Hashimiyah Health Sector ID

> This guide describes the current application behavior. Permissions may differ by approved role. Never enter real employee data into an unapproved environment.

## 1. Employee guide

1. Open the employee portal using the official URL approved by قطاع الهاشمية للرعاية الصحية الأولية.
2. Use the phone camera to capture the national ID inside the frame. OCR runs locally in the browser; OCR is not identity proof and does not replace matching the employee registry.
3. Review the extracted name and number and correct errors before continuing.
4. After registry verification, capture or upload a suitable personal portrait.
5. Enter the required phone number. It is not printed on the badge.
6. Review the form and submit once. Wait for the confirmation message.
7. Track the request using the status shown in the portal. Contact HR if the status does not update.

**If camera or OCR fails:** Check camera permission, lighting, focus, and card alignment. Manual entry may be available where the interface allows it, but never bypass the administrative identity match.

## 2. Human Resources guide

1. Sign in using an account created by the System Administrator.
2. Open Employee Registry or Excel Import from the HR dashboard.
3. Use the approved template and keep the required columns: employee number, full name, national ID, and phone number.
4. Review the preview, valid-row count, errors, and warnings before submission.
5. Upload the staged batch and review the server-generated preview.
6. Do not approve a batch containing errors. Cancel an unapproved batch, correct the source file, and preview it again.
7. Use the employee's stable identifier for transfers. Record the transfer reason and verify the assignment history after the operation.
8. Do not grant additional accounts or permissions; that is the System Administrator's responsibility.

## 3. System Administrator guide

1. Use the System Administrator account only for central administrative tasks.
2. Review accounts and permissions before granting access.
3. Apply least privilege and bind HR permissions to an explicitly approved organizational scope.
4. Read or review permission does not imply print, design, or user-administration permission.
5. Review the audit log after sensitive operations.
6. Disable accounts that are no longer authorized under a documented administrative process.
7. Never run D1 migrations, reinitialize, or restore Production without an approved plan and a tested backup.

## 4. Badge printing guide

1. Open badge preview only after the request and design have been approved.
2. Verify the name, portrait, badge number, workplace, and expiration date.
3. Use the physical CR80 card size: 53.98 × 85.60 mm (approximately 54 × 86 mm).
4. Set printer scaling to Actual Size / 100%; disable Fit to Page and Shrink to Fit.
5. Test front/back alignment and punch-safe margins on a sample card before production.
6. Scan the QR code from the printed card and confirm that the public verification page shows status only, with no personal data.
7. Mark the badge as printed only after a physical card has actually printed. Opening the print dialog is not proof of successful printing.

**Important:** Printing multiple badges on A4/A3 sheets is not approved merely because single-card CR80 printing works. It requires a separate sheet layout and duplex-alignment validation.

## 5. Offline operation

- The PWA shell and previously downloaded static assets may open offline.
- OCR may work offline only after the OCR library and language data have been downloaded successfully.
- Sign-in, employee verification, request submission, administration, and approved printing require a server connection.
- Sensitive requests are not stored in Cache Storage while offline.
- If the result of a submission is uncertain, do not submit again immediately. Reconnect, refresh the server-side request status, then contact HR if the outcome remains unclear.
- After connectivity returns, confirm the request state from the server. This version does not provide offline synchronization for sensitive requests.

## 6. Common troubleshooting

| Problem | Action |
|---|---|
| Camera does not open | Grant browser camera permission, use HTTPS, and reopen the page |
| OCR is inaccurate | Improve lighting, align the card in the frame, and review the extracted text manually |
| Request cannot be submitted | Check connectivity and required fields; check request status before retrying |
| A page or menu is unavailable | The account may lack permission; ask the System Administrator to review authorization |
| Design is missing from preview | The design and official logo must be approved first |
| QR code does not scan | Check print quality, contrast, and size, then test the physical card |
| Offline page appears | Do not enter sensitive data; reconnect and refresh |

## Guide limitations

This guide does not prove that all features have passed field acceptance. Actual testing on approved Android devices and printers, user training, and approval by the responsible authority are required before government operation.
