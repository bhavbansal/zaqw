const State = {
  checkoutStep: 4,
  checkoutTableId: "tbl_2"
};

let callCount = 0;

const UIController = {
  closeModal(modalId) {
    callCount++;
    if (callCount > 100) {
      throw new RangeError("Maximum call stack size exceeded in closeModal recursion!");
    }
    if (modalId === "modalPosCheckout" && typeof State !== "undefined" && State.checkoutStep === 4) {
      if (typeof CheckoutWizardController !== "undefined" && CheckoutWizardController.finishAndReleaseTable) {
        CheckoutWizardController.finishAndReleaseTable();
      }
    }
  }
};

const CheckoutWizardController = {
  settleAndReleaseTable(tableId) {},
  finishAndReleaseTable() {
    callCount++;
    if (callCount > 100) {
      throw new RangeError("Maximum call stack size exceeded in finishAndReleaseTable recursion!");
    }
    const tableId = State.checkoutTableId;
    if (tableId) {
      this.settleAndReleaseTable(tableId);
      State.checkoutTableId = null;
    }

    UIController.closeModal("modalPosCheckout");
    // This line would never be reached because of the infinite recursion!
    console.log("SUCCESSFULLY SWITCHED SUBVIEW");
  }
};

try {
  CheckoutWizardController.finishAndReleaseTable();
} catch (e) {
  console.log("REPRODUCED BUG:", e.message);
}
