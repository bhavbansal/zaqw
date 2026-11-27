// Verification test for Step 4 Actions: WhatsApp, Instant Print, Merchant Copy, Entries View, Reopen Table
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

// Check index.html for all required Step 4 buttons
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

assert(indexHtml.includes('id="btnInstantPrintReceipt"'), "index.html has btnInstantPrintReceipt");
assert(indexHtml.includes('id="btnPrintMerchantCopy"'), "index.html has btnPrintMerchantCopy");
assert(indexHtml.includes('id="btnSendWhatsAppReceipt"'), "index.html has btnSendWhatsAppReceipt");
assert(indexHtml.includes('id="btnPrintReceiptPreview"'), "index.html has btnPrintReceiptPreview");
assert(indexHtml.includes('id="btnViewSettledOrderEntries"'), "index.html has btnViewSettledOrderEntries");
assert(indexHtml.includes('id="btnReopenSameTable"'), "index.html has btnReopenSameTable");
assert(indexHtml.includes('id="reopenTableLabel"'), "index.html has reopenTableLabel");

// Read checkout.js code
const checkoutCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'checkout.js'), 'utf8');
assert(checkoutCode.includes('triggerInstantThermalPrint'), "checkout.js defines triggerInstantThermalPrint");
assert(checkoutCode.includes('sendWhatsAppReceipt'), "checkout.js defines sendWhatsAppReceipt");
assert(checkoutCode.includes('viewSettledOrderInEntries'), "checkout.js defines viewSettledOrderInEntries");
assert(checkoutCode.includes('reopenOrderOnSameTable'), "checkout.js defines reopenOrderOnSameTable");
assert(checkoutCode.includes('isMerchantCopy = false'), "checkout.js openThermalReceiptPreview accepts isMerchantCopy flag");
assert(checkoutCode.includes('*** MERCHANT COPY / STORE RECORD ***'), "checkout.js includes Merchant Copy header");
assert(checkoutCode.includes('Cashier / Staff Sign'), "checkout.js includes Cashier / Staff signature line in Merchant Copy");

console.log(`\n🎉 All ${testsPassed}/${testsTotal} automated checks passed!`);
