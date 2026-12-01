---
name: ALTAMO Additional Photo Requests
description: Delivery requirements for product-page requests for extra photos.
---

Send requests for additional product photos automatically from the site to **info@altamo.store** using the corporate mailbox's Reg.ru SMTP configuration after the site is migrated to Russian hosting. Do not use Resend. Until SMTP is connected, do not transmit or persist form data and do not show a successful-submission message; clearly state that the request was not sent.

The form requires the customer's name, preferred contact method and matching phone/email value, plus consent. The optional message may be blank. Include the current product title and article automatically.

**Why:** The user specified Reg.ru SMTP for this Russian-hosting migration and explicitly said not to show false confirmation before mail delivery is connected.

**How to apply:** Keep the form's validation and product context in place. On migration, configure SMTP credentials through the hosting's secure environment-variable mechanism, send server-side to the corporate address, avoid logging personal fields, and only show the thank-you message after the SMTP provider confirms acceptance.
