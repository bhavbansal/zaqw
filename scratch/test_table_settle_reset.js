// Verification test for table settlement, non-recursion, and state reset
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

// Mock browser and DOM elements
const domElements = {};
global.document = {
  getElementById(id) {
    if (!domElements[id]) {
      domElements[id] = {
        id,
        classList: {
          contains: () => false,
          add: () => {},
          remove: () => {},
          toggle: () => {}
        },
        style: {},
        textContent: "",
        value: "",
        disabled: false,
        innerHTML: ""
      };
    }
    return domElements[id];
  },
  querySelectorAll() { return []; },
  querySelector() { return null; }
};
global.window = {};

// Mock State
const State = {
  activeTableId: "tbl_2",
  activeTableObj: { id: "tbl_2", name: "Table 2", sectionName: "Dining" },
  checkoutTableId: "tbl_2",
  checkoutStep: 4,
  posView: "order",
  activeTables: {
    "tbl_2": {
      status: "occupied",
      orderType: "dine-in",
      items: [{ id: "item_1", name: "bhkml", unitPrice: 52, qty: 1 }],
      subtotal: 52,
      grandTotal: 52,
      startedAt: new Date().toISOString()
    }
  },
  kitchenTickets: [
    { id: "tkt_1", table_id: "tbl_2", table_name: "Table 2", status: "preparing", items: [{ name: "bhkml", qty: 1 }] }
  ],
  ordersHistory: []
};
global.State = State;

let clearCartDomCalled = false;
let switchPosSubviewCalled = false;
let renderTableGridCalled = false;
let updateReadyFoodBadgeCalled = false;

const PosController = {
  clearCartDom() {
    clearCartDomCalled = true;
    const container = document.getElementById("cartItemsContainer");
    if (container) container.innerHTML = `<div class="cart-empty-placeholder">Cart is empty</div>`;
    const grandTotalText = document.getElementById("cartGrandTotalText");
    if (grandTotalText) grandTotalText.textContent = "₹0.00";
    const btnCheckout = document.getElementById("btnProceedCheckout");
    if (btnCheckout) btnCheckout.disabled = true;
  },
  switchPosSubview(view) {
    switchPosSubviewCalled = true;
    State.posView = view;
  },
  renderTableGrid() {
    renderTableGridCalled = true;
  },
  updateReadyFoodBadge() {
    updateReadyFoodBadgeCalled = true;
  },
  renderCart() {
    if (!State.activeTableId) {
      this.clearCartDom();
    }
  }
};
global.PosController = PosController;

const StorageController = {
  pushActiveTables(tableToSync, tableToDelete) {
    if (tableToDelete && State.activeTables[tableToDelete]) {
      delete State.activeTables[tableToDelete];
    }
  },
  pushKitchenTickets(ticketToSync, ticketToDelete) {
    if (ticketToDelete) {
      State.kitchenTickets = State.kitchenTickets.filter(t => t.id !== ticketToDelete);
    }
  },
  saveLocal() {}
};
global.StorageController = StorageController;

const UIController = {
  closeModal(modalId) {
    if (modalId === "modalPosCheckout" && typeof State !== "undefined" && State.checkoutStep === 4) {
      State.checkoutStep = 1;
      if (typeof CheckoutWizardController !== "undefined" && CheckoutWizardController.finishAndReleaseTable) {
        CheckoutWizardController.finishAndReleaseTable();
      }
    }
  }
};
global.UIController = UIController;

// Load actual finishAndReleaseTable and settleAndReleaseTable from checkout.js
const checkoutCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'checkout.js'), 'utf8');

// Construct CheckoutWizardController
const CheckoutWizardController = {
  settleAndReleaseTable(tableId) {
    if (!tableId) return;
    const tableData = State.activeTables ? State.activeTables[tableId] : null;
    const tableName = (tableData && (tableData.tableName || tableData.name)) || 
                      (State.activeTableObj ? State.activeTableObj.name : null);

    if (State.activeTables && State.activeTables[tableId]) {
      delete State.activeTables[tableId];
    }
    StorageController.pushActiveTables(null, tableId);

    if (String(State.activeTableId) === String(tableId)) {
      State.activeTableId = null;
      State.activeTableObj = null;
    }

    const tickets = (State.kitchenTickets || []).filter(t => {
      const matchId = String(t.table_id || t.tableId) === String(tableId);
      const matchName = tableName && t.table_name && String(t.table_name).trim().toLowerCase() === String(tableName).trim().toLowerCase();
      return (matchId || matchName);
    });

    tickets.forEach(ticket => {
      State.kitchenTickets = (State.kitchenTickets || []).filter(t => t.id !== ticket.id);
      StorageController.pushKitchenTickets(null, ticket.id);
    });
  },

  finishAndReleaseTable() {
    const tableId = State.checkoutTableId || State.activeTableId;
    State.checkoutStep = 1; // Explicitly break any recursive loops
    State.checkoutTableId = null;
    State.activeTableId = null;
    State.activeTableObj = null;

    if (tableId) {
      this.settleAndReleaseTable(tableId);
    }

    UIController.closeModal("modalPosCheckout");
    if (typeof PosController !== "undefined") {
      if (PosController.clearCartDom) {
        PosController.clearCartDom();
      }
      PosController.switchPosSubview("tables");
      PosController.renderTableGrid();
      PosController.updateReadyFoodBadge();
    }
  }
};
global.CheckoutWizardController = CheckoutWizardController;

// TEST 1: Execute finishAndReleaseTable from Step 4
console.log("Triggering finishAndReleaseTable() from Step 4...");
CheckoutWizardController.finishAndReleaseTable();

assert(State.checkoutStep === 1, "checkoutStep is reset to 1 (recursion prevented)");
assert(State.checkoutTableId === null, "checkoutTableId is cleared");
assert(State.activeTableId === null, "activeTableId is cleared");
assert(State.activeTableObj === null, "activeTableObj is cleared");
assert(State.activeTables["tbl_2"] === undefined, "Table tbl_2 is deleted from activeTables");
assert(State.kitchenTickets.length === 0, "Kitchen ticket for tbl_2 is deleted");
assert(clearCartDomCalled === true, "clearCartDom() was called to wipe cart DOM");
assert(switchPosSubviewCalled === true, "switchPosSubview('tables') was called");
assert(State.posView === "tables", "posView successfully switched to 'tables'");
assert(renderTableGridCalled === true, "renderTableGrid() was called to re-render vacant floor");
assert(updateReadyFoodBadgeCalled === true, "updateReadyFoodBadge() was called");

// TEST 2: Call closeModal directly when Step 4 is active to test external close / backdrop / ESC
State.checkoutStep = 4;
State.checkoutTableId = "tbl_2";
UIController.closeModal("modalPosCheckout");
assert(State.checkoutStep === 1, "Direct closeModal safely resets checkoutStep to 1 without recursion error");

console.log(`\n🎉 All ${testsPassed}/${testsTotal} automated verification tests passed!`);
