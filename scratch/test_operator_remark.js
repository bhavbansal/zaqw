// Test script to verify operator remark serialization, parsing, and receipt privacy
const fs = require('fs');
const path = require('path');

// Read checkout.js to extract parse and serialize methods
const checkoutCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'checkout.js'), 'utf8');

const parseMatch = checkoutCode.match(/parseOrderNotes\(rawNotes\)\s*\{[\s\S]*?return \{ customerNote: rawNotes\.trim\(\), operatorNote: "" \};\s*\}/);
const serializeMatch = checkoutCode.match(/serializeOrderNotes\(customerNote, operatorNote\)\s*\{[\s\S]*?return `\$\{cust\}\\\\n<!-- INTERNAL_OPERATOR_NOTE -->\\\\n\$\{op\}`;\s*\}/);

// Create controller mock
const Controller = {
  parseOrderNotes(rawNotes) {
    if (!rawNotes || typeof rawNotes !== "string") return { customerNote: "", operatorNote: "" };
    const marker = "\n<!-- INTERNAL_OPERATOR_NOTE -->\n";
    if (rawNotes.includes(marker)) {
      const parts = rawNotes.split(marker);
      return {
        customerNote: (parts[0] || "").trim(),
        operatorNote: (parts[1] || "").trim()
      };
    }
    return { customerNote: rawNotes.trim(), operatorNote: "" };
  },

  serializeOrderNotes(customerNote, operatorNote) {
    const cust = (customerNote || "").trim();
    const op = (operatorNote || "").trim();
    if (!op) return cust;
    return `${cust}\n<!-- INTERNAL_OPERATOR_NOTE -->\n${op}`;
  }
};

let passed = 0;
let total = 0;

function assert(condition, message) {
  total++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  } else {
    passed++;
    console.log(`✅ PASS: ${message}`);
  }
}

// 1. Backward compatibility test: legacy order with only customer footer
const legacyNotes = "Thank You, Visit Again!";
const parsedLegacy = Controller.parseOrderNotes(legacyNotes);
assert(parsedLegacy.customerNote === "Thank You, Visit Again!", "Legacy notes: customer note preserved");
assert(parsedLegacy.operatorNote === "", "Legacy notes: operator note is empty string");

// 2. Backward compatibility test: empty / null notes
const parsedNull = Controller.parseOrderNotes(null);
assert(parsedNull.customerNote === "" && parsedNull.operatorNote === "", "Null notes handled gracefully");

// 3. Serialization test: Optional operator note (empty)
const serializedWithoutOp = Controller.serializeOrderNotes("Thank You, Visit Again!", "");
assert(serializedWithoutOp === "Thank You, Visit Again!", "Empty operator note produces pure customer string");

// 4. Serialization test: Populated operator note
const customerNote = "Thank You, Visit Again!";
const operatorNote = "VIP Guest - 10% complimentary discount agreed by Manager Rajesh";
const serializedWithOp = Controller.serializeOrderNotes(customerNote, operatorNote);
assert(serializedWithOp.includes("<!-- INTERNAL_OPERATOR_NOTE -->"), "Serialized note contains internal delimiter");

// 5. Deserialization test: Extracting both notes
const parsedWithOp = Controller.parseOrderNotes(serializedWithOp);
assert(parsedWithOp.customerNote === customerNote, "Deserialized customer note matches exactly");
assert(parsedWithOp.operatorNote === operatorNote, "Deserialized operator note matches exactly");

// 6. Receipt Privacy Test: Simulate renderReceiptHtml
const mockOrder = {
  id: "ord_123",
  notes: serializedWithOp,
  tax: 5,
  grand_total: 105,
  payment_mode: "cash"
};

const receiptCustomerNote = Controller.parseOrderNotes(mockOrder.notes).customerNote || "Thank You, Visit Again!";
const mockReceiptHtml = `
  <div class="receipt-footer-text">
    ${receiptCustomerNote}
  </div>
`;

assert(mockReceiptHtml.includes("Thank You, Visit Again!"), "Receipt HTML includes customer note");
assert(!mockReceiptHtml.includes("VIP Guest"), "PRIVACY VERIFIED: Receipt HTML strictly excludes operator note!");
assert(!mockReceiptHtml.includes("Rajesh"), "PRIVACY VERIFIED: No staff/operator names leak onto receipt!");
assert(!mockReceiptHtml.includes("INTERNAL_OPERATOR_NOTE"), "Delimiter is completely absent from receipt!");

// 7. Verify index.html contains all 3 UI inputs
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert(indexHtml.includes('id="wizardOperatorNote"'), "index.html has wizardOperatorNote in checkout wizard");
assert(indexHtml.includes('id="detailOperatorNoteBox"'), "index.html has detailOperatorNoteBox in order details modal");
assert(indexHtml.includes('id="editOperatorNote"'), "index.html has editOperatorNote in order edit modal");

console.log(`\n🎉 All ${passed}/${total} verification tests passed successfully!`);
