// Automated verification for Step 4 UI/UX and accessibility overhaul
const fs = require('fs');
const path = require('path');

let testsPassed = 0;
let testsTotal = 0;

function assert(condition, message) {
  testsTotal++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  } else {
    testsPassed++;
    console.log(`✅ PASS: ${message}`);
  }
}

// 1. Verify index.html structure
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

assert(html.includes('id="successOrderMetaRow"'), "index.html has #successOrderMetaRow");
assert(html.includes('id="successInvoiceTag"'), "index.html has #successInvoiceTag");
assert(html.includes('id="successTableTag"'), "index.html has #successTableTag");
assert(html.includes('id="successAmountTag"'), "index.html has #successAmountTag");
assert(html.includes('id="successPayModeTag"'), "index.html has #successPayModeTag");

assert(html.includes('id="btnInstantPrintReceipt"'), "index.html has #btnInstantPrintReceipt");
assert(html.includes('id="btnSendWhatsAppReceipt"'), "index.html has #btnSendWhatsAppReceipt");
assert(html.includes('id="btnPrintMerchantCopy"'), "index.html has #btnPrintMerchantCopy");
assert(html.includes('id="btnPrintReceiptPreview"'), "index.html has #btnPrintReceiptPreview");
assert(html.includes('id="btnViewSettledOrderEntries"'), "index.html has #btnViewSettledOrderEntries");
assert(html.includes('id="btnReopenSameTable"'), "index.html has #btnReopenSameTable");
assert(html.includes('id="btnFinishOrderDone"'), "index.html has #btnFinishOrderDone");

// Verify vector SVGs in Step 4
assert(html.includes('class="success-checkmark-circle"'), "Dual-ring checkmark present");
assert(html.includes('class="success-tile-icon whatsapp-icon-wrap"'), "WhatsApp brand icon present");

// Verify no raw emojis in Step 4 buttons
const step4Match = html.match(/<!-- STEP 4: Success & Automation -->[\s\S]*?<!-- 7\. POS KITCHEN/);
if (step4Match) {
  const step4Html = step4Match[0];
  assert(!step4Html.includes('🖨️'), "No 🖨️ emoji in Step 4");
  assert(!step4Html.includes('🧾'), "No 🧾 emoji in Step 4");
  assert(!step4Html.includes('💬'), "No 💬 emoji in Step 4");
  assert(!step4Html.includes('👁️'), "No 👁️ emoji in Step 4");
  assert(!step4Html.includes('📋'), "No 📋 emoji in Step 4");
  assert(!step4Html.includes('🔁'), "No 🔁 emoji in Step 4");
  assert(!step4Html.includes('✨'), "No ✨ emoji in Step 4");
}

// 2. Verify style.css
const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
assert(css.includes('.success-action-tile'), "style.css defines .success-action-tile");
assert(css.includes('.whatsapp-tile'), "style.css defines .whatsapp-tile");
assert(css.includes('.success-meta-strip'), "style.css defines .success-meta-strip");
assert(css.includes('.success-glow-halo'), "style.css defines .success-glow-halo");
assert(css.includes('.success-primary-cta'), "style.css defines .success-primary-cta");
assert(css.includes('.success-keyboard-hint'), "style.css defines .success-keyboard-hint");

// 3. Verify checkout.js logic
const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'checkout.js'), 'utf8');
assert(js.includes('successInvoiceTag'), "checkout.js populates successInvoiceTag");
assert(js.includes('successTableTag'), "checkout.js populates successTableTag");
assert(js.includes('successAmountTag'), "checkout.js populates successAmountTag");
assert(js.includes('successPayModeTag'), "checkout.js populates successPayModeTag");
assert(js.includes('reopenTableLabel'), "checkout.js updates reopenTableLabel");
assert(js.includes('e.key === " " || e.key === "Enter"'), "checkout.js has keyboard dismiss support");

console.log(`\n🎉 All ${testsPassed}/${testsTotal} automated checks passed successfully!`);
