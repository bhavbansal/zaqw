// --------------------------------------------------------------------------
// 8. 4-STEP CHECKOUT WIZARD CONTROLLER
// --------------------------------------------------------------------------
const CheckoutWizardController = {
  wizardDiscountMode: "percent",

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
  },

  init() {
    // Step 1: Customer Phone Navigation & Strict Validation
    const phoneInput = document.getElementById("wizardCustomerPhone");
    if (phoneInput) {
      // 1. Only allow typing numeric digits & navigation keys
      phoneInput.addEventListener("keydown", (e) => {
        const allowedNavKeys = [
          "Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Escape", "Home", "End"
        ];
        if (allowedNavKeys.includes(e.key) || e.ctrlKey || e.metaKey) {
          if (e.key === "Enter") {
            e.preventDefault();
            const btnStep1Next = document.getElementById("btnWizardStep1Next");
            if (btnStep1Next) btnStep1Next.click();
          }
          return;
        }

        // Block anything that is not a numeric digit 0-9
        if (!/^\d$/.test(e.key)) {
          e.preventDefault();
          return;
        }

        // Block typing if already 10 digits and user hasn't selected any text
        const selLength = (phoneInput.selectionEnd || 0) - (phoneInput.selectionStart || 0);
        if (phoneInput.value.length >= 10 && selLength === 0) {
          e.preventDefault();
        }
      });

      // 2. Strict input sanitization (strips non-digits, max 10 chars)
      phoneInput.addEventListener("input", (e) => {
        let clean = e.target.value.replace(/\D/g, "");
        if (clean.length > 10) {
          clean = clean.slice(0, 10);
        }
        e.target.value = clean;
        this.updatePhoneValidationUI(clean);
      });

      // 3. Paste handler (only extracts digits up to 10)
      phoneInput.addEventListener("paste", (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData("text") || "";
        const cleanDigits = pasted.replace(/\D/g, "");
        const curVal = phoneInput.value;
        const start = phoneInput.selectionStart || 0;
        const end = phoneInput.selectionEnd || 0;
        const combined = (curVal.slice(0, start) + cleanDigits + curVal.slice(end)).replace(/\D/g, "").slice(0, 10);
        phoneInput.value = combined;
        const newCaret = Math.min(combined.length, start + cleanDigits.length);
        phoneInput.setSelectionRange(newCaret, newCaret);
        this.updatePhoneValidationUI(combined);
      });
    }

    const btnGuest = document.getElementById("btnWizardGuestCheckout");
    if (btnGuest) {
      btnGuest.addEventListener("click", () => {
        State.checkoutCustomerPhone = "Guest";
        const pInp = document.getElementById("wizardCustomerPhone");
        if (pInp) {
          pInp.value = "";
          pInp.classList.remove("input-error");
        }
        const pMsg = document.getElementById("phoneValidationMsg");
        if (pMsg) {
          pMsg.textContent = "Enter 10-digit mobile number";
          pMsg.className = "input-helper-text";
        }
        this.goToStep(2);
      });
    }

    const btnStep1Next = document.getElementById("btnWizardStep1Next");
    if (btnStep1Next) {
      btnStep1Next.addEventListener("click", () => {
        const phoneInp = document.getElementById("wizardCustomerPhone");
        const val = (phoneInp ? phoneInp.value : "").trim().replace(/\D/g, "");
        if (phoneInp) phoneInp.value = val;

        if (val.length === 0) {
          this.showPhoneError("Please enter a 10-digit mobile number, or click 'Without Mobile (Guest)'.");
          return;
        }

        if (val.length !== 10) {
          this.showPhoneError(`Mobile number must be exactly 10 digits (currently ${val.length}/10). Not more, not less.`);
          return;
        }

        State.checkoutCustomerPhone = val;
        this.goToStep(2);
      });
    }

    // Step 2: Adjustments Navigation
    const btnStep2Back = document.getElementById("btnWizardStep2Back");
    if (btnStep2Back) btnStep2Back.addEventListener("click", () => this.goToStep(1));

    const btnStep2Next = document.getElementById("btnWizardStep2Next");
    if (btnStep2Next) {
      btnStep2Next.addEventListener("click", () => {
        const tableData = State.activeTables[State.checkoutTableId];
        if (tableData) {
          const subtotal = tableData.subtotal || 0;
          const discInput = document.getElementById("wizardDiscountInput");
          const taxInput = document.getElementById("wizardTaxInput");
          const rawDisc = parseFloat(discInput ? discInput.value : 0) || 0;
          const isFlat = this.wizardDiscountMode === "flat";

          let discountAmount = 0;
          if (rawDisc > 0) {
            discountAmount = isFlat ? rawDisc : (subtotal * rawDisc) / 100;
            tableData.discountType = isFlat ? "flat" : "percent";
            tableData.discountValue = rawDisc;
          } else {
            tableData.discountType = "none";
            tableData.discountValue = 0;
          }
          discountAmount = Math.max(0, Math.min(discountAmount, subtotal));
          tableData.calculatedDiscount = discountAmount;

          const taxable = Math.max(0, subtotal - discountAmount);
          let taxRate = 0;
          if (taxInput && taxInput.value !== "") {
            const parsed = parseFloat(taxInput.value);
            taxRate = isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed));
          }
          const taxAmount = (taxable * taxRate) / 100;
          tableData.taxRate = taxRate;
          tableData.calculatedTax = taxAmount;
          tableData.grandTotal = taxable + taxAmount;

          State.checkoutDiscount = discountAmount;
          State.checkoutTaxRate = taxRate;

          if (typeof StorageController !== "undefined" && StorageController.pushActiveTables) {
            StorageController.pushActiveTables();
          }
          if (typeof CartController !== "undefined" && CartController.renderCart && State.activeTable === State.checkoutTableId) {
            CartController.renderCart();
          }
        }
        this.goToStep(3);
      });
    }

    // Step 2: Discount Mode Toggle (% vs ₹)
    const btnDiscPercent = document.getElementById("btnWizardDiscPercent");
    const btnDiscFlat = document.getElementById("btnWizardDiscFlat");
    const discLabel = document.getElementById("wizardDiscountLabel");
    const discSymbol = document.getElementById("wizardDiscountSymbol");
    const discInput = document.getElementById("wizardDiscountInput");

    if (btnDiscPercent) {
      btnDiscPercent.addEventListener("click", () => {
        this.wizardDiscountMode = "percent";
        btnDiscPercent.classList.add("active");
        if (btnDiscFlat) btnDiscFlat.classList.remove("active");
        if (discLabel) discLabel.textContent = "Discount Percentage (%)";
        if (discSymbol) discSymbol.textContent = "%";
        this.updateWizardAdjustmentsMath();
      });
    }

    if (btnDiscFlat) {
      btnDiscFlat.addEventListener("click", () => {
        this.wizardDiscountMode = "flat";
        btnDiscFlat.classList.add("active");
        if (btnDiscPercent) btnDiscPercent.classList.remove("active");
        if (discLabel) discLabel.textContent = "Discount Amount (₹)";
        if (discSymbol) discSymbol.textContent = "₹";
        this.updateWizardAdjustmentsMath();
      });
    }

    // Step 2: Clear Discount Button
    const btnClearDisc = document.getElementById("btnWizardClearDiscount");
    if (btnClearDisc) {
      btnClearDisc.addEventListener("click", () => {
        if (discInput) discInput.value = 0;
        this.updateWizardAdjustmentsMath();
      });
    }

    // Step 2: Standard GST Presets Chips
    const taxChips = document.querySelectorAll("#wizardTaxPresetsGrid .tax-preset-chip");
    taxChips.forEach(chip => {
      chip.addEventListener("click", () => {
        const rate = parseFloat(chip.dataset.rate) || 0;
        const taxInput = document.getElementById("wizardTaxInput");
        if (taxInput) taxInput.value = rate;
        this.syncWizardTaxChips(rate);
        this.updateWizardAdjustmentsMath();
      });
    });

    // Step 2: Custom Tax Rate Input and Discount Input listeners
    const taxInput = document.getElementById("wizardTaxInput");
    if (taxInput) {
      taxInput.addEventListener("input", () => {
        const rate = parseFloat(taxInput.value);
        this.syncWizardTaxChips(isNaN(rate) ? null : rate);
        this.updateWizardAdjustmentsMath();
      });
    }
    if (discInput) {
      discInput.addEventListener("input", () => this.updateWizardAdjustmentsMath());
    }

    // Step 3: Payment Method Selection
    document.querySelectorAll(".pay-method-card").forEach(card => {
      card.addEventListener("click", () => {
        document.querySelectorAll(".pay-method-card").forEach(c => c.classList.remove("active"));
        card.classList.add("active");
        const method = card.dataset.method;
        this.selectPaymentMethod(method);
      });
    });

    // Split Payment Inputs
    ["splitCashInput", "splitUpiInput", "splitCardInput"].forEach(id => {
      const inp = document.getElementById(id);
      if (inp) {
        inp.addEventListener("input", () => this.recalculateSplitBalance());
      }
    });

    const btnStep3Back = document.getElementById("btnWizardStep3Back");
    if (btnStep3Back) btnStep3Back.addEventListener("click", () => this.goToStep(2));

    // Finalize Order Button
    const btnFinalize = document.getElementById("btnFinalizeOrder");
    if (btnFinalize) {
      btnFinalize.addEventListener("click", () => this.finalizeOrder());
    }

    // Step 4: Actions
    const btnInstantPrint = document.getElementById("btnInstantPrintReceipt");
    if (btnInstantPrint) {
      btnInstantPrint.addEventListener("click", () => this.triggerInstantThermalPrint());
    }

    const btnMerchantPrint = document.getElementById("btnPrintMerchantCopy");
    if (btnMerchantPrint) {
      btnMerchantPrint.addEventListener("click", () => this.openThermalReceiptPreview(true));
    }

    const btnWhatsApp = document.getElementById("btnSendWhatsAppReceipt");
    if (btnWhatsApp) {
      btnWhatsApp.addEventListener("click", () => this.sendWhatsAppReceipt());
    }

    const btnViewInEntries = document.getElementById("btnViewSettledOrderEntries");
    if (btnViewInEntries) {
      btnViewInEntries.addEventListener("click", () => this.viewSettledOrderInEntries());
    }

    const btnReopenTable = document.getElementById("btnReopenSameTable");
    if (btnReopenTable) {
      btnReopenTable.addEventListener("click", () => this.reopenOrderOnSameTable());
    }

    const btnPrintPreview = document.getElementById("btnPrintReceiptPreview");
    if (btnPrintPreview) {
      btnPrintPreview.addEventListener("click", () => this.openThermalReceiptPreview(false));
    }

    const btnBluetooth = document.getElementById("btnWebBluetoothPrint");
    if (btnBluetooth) {
      btnBluetooth.addEventListener("click", () => this.triggerBluetoothEscPos());
    }

    const btnPrintNow = document.getElementById("btnTriggerPrintWindow");
    if (btnPrintNow) {
      btnPrintNow.addEventListener("click", () => window.print());
    }

    const btnFinishDone = document.getElementById("btnFinishOrderDone");
    if (btnFinishDone) {
      btnFinishDone.addEventListener("click", () => this.finishAndReleaseTable());
    }

    const wizardCloseBtn = document.querySelector(".wizard-close");
    if (wizardCloseBtn) {
      wizardCloseBtn.addEventListener("click", () => {
        if (State.checkoutStep === 4) {
          this.finishAndReleaseTable();
        }
      });
    }

    // Step 4: Keyboard ergonomic dismiss (Space or Enter returns to floor grid)
    window.addEventListener("keydown", (e) => {
      if (State.checkoutStep === 4) {
        if (e.key === " " || e.key === "Enter") {
          const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : "";
          if (activeTag !== "input" && activeTag !== "textarea") {
            e.preventDefault();
            this.finishAndReleaseTable();
          }
        }
      }
    });
  },

  openWizard(tableId) {
    if (!tableId) return;
    if (typeof StorageController !== "undefined" && StorageController.flushPendingPushesForTable) {
      StorageController.flushPendingPushesForTable(tableId);
    }
    const tableData = State.activeTables[tableId];
    if (!tableData || !tableData.items || tableData.items.length === 0) {
      alert("Cart is empty. Please add items before checking out.");
      return;
    }

    State.checkoutTableId = tableId;
    State.checkoutStep = 1;

    // Set Table pill
    const pill = document.getElementById("checkoutTablePill");
    if (pill) pill.textContent = State.activeTableObj ? State.activeTableObj.name : tableId;

    // Reset phone
    const phoneInput = document.getElementById("wizardCustomerPhone");
    if (phoneInput) {
      phoneInput.value = "";
      phoneInput.classList.remove("input-error");
    }
    const phoneMsg = document.getElementById("phoneValidationMsg");
    if (phoneMsg) {
      phoneMsg.textContent = "Enter 10-digit mobile number";
      phoneMsg.className = "input-helper-text";
    }

    // Initialize adjustments controls from tableData
    const discInput = document.getElementById("wizardDiscountInput");
    const taxInput = document.getElementById("wizardTaxInput");
    const discLabel = document.getElementById("wizardDiscountLabel");
    const discSymbol = document.getElementById("wizardDiscountSymbol");
    const btnPercent = document.getElementById("btnWizardDiscPercent");
    const btnFlat = document.getElementById("btnWizardDiscFlat");

    const isFlat = tableData && tableData.discountType === "flat";
    this.wizardDiscountMode = isFlat ? "flat" : "percent";

    if (btnPercent) btnPercent.classList.toggle("active", !isFlat);
    if (btnFlat) btnFlat.classList.toggle("active", isFlat);
    if (discLabel) discLabel.textContent = isFlat ? "Discount Amount (₹)" : "Discount Percentage (%)";
    if (discSymbol) discSymbol.textContent = isFlat ? "₹" : "%";

    if (discInput) {
      if (tableData && tableData.discountType !== "none" && tableData.discountValue !== undefined) {
        discInput.value = tableData.discountValue;
      } else {
        discInput.value = 0;
      }
    }

    const currentTaxRate = (tableData && tableData.taxRate !== undefined) ? tableData.taxRate : 0;
    if (taxInput) taxInput.value = currentTaxRate;

    this.syncWizardTaxChips(currentTaxRate);

    // Set dynamic receipt footer note
    const noteInput = document.getElementById("wizardBillNote");
    const defaultFooter = (State.settings && State.settings.receipt_footer) ? State.settings.receipt_footer : "Thank You, Visit Again!";
    if (noteInput) {
      noteInput.value = defaultFooter;
      noteInput.placeholder = defaultFooter;
    }

    const opNoteInput = document.getElementById("wizardOperatorNote");
    if (opNoteInput) {
      opNoteInput.value = "";
    }

    // Render left summary pane
    this.renderWizardSummary();
    this.updateWizardAdjustmentsMath();

    // Reset payment cards to cash
    document.querySelectorAll(".pay-method-card").forEach(c => c.classList.remove("active"));
    const cashCard = document.querySelector(".pay-method-card[data-method='cash']");
    if (cashCard) cashCard.classList.add("active");
    this.selectPaymentMethod("cash");

    this.goToStep(1);
    UIController.openModal("modalPosCheckout");
  },

  goToStep(stepNumber) {
    State.checkoutStep = stepNumber;

    // Update stepper indicators
    document.querySelectorAll(".step-indicator").forEach(ind => {
      const num = parseInt(ind.dataset.step, 10);
      ind.classList.toggle("active", num <= stepNumber);
    });

    // Update step containers
    for (let i = 1; i <= 4; i++) {
      const body = document.getElementById(`wizardStep${i}`);
      if (body) {
        if (i === stepNumber) {
          body.classList.add("active");
        } else {
          body.classList.remove("active");
        }
      }
    }

    if (stepNumber === 1) {
      const pInp = document.getElementById("wizardCustomerPhone");
      if (pInp) {
        setTimeout(() => pInp.focus(), 120);
      }
    }

    if (stepNumber === 3) {
      this.prepareStep3Payment();
      const billNoteInp = document.getElementById("wizardBillNote");
      const defaultNote = (State.settings && State.settings.receipt_footer) ? State.settings.receipt_footer : "Thank You, Visit Again!";
      if (billNoteInp && !billNoteInp.value.trim()) {
        billNoteInp.value = defaultNote;
      }
    }
  },

  updatePhoneValidationUI(val) {
    const phoneInput = document.getElementById("wizardCustomerPhone");
    const msgEl = document.getElementById("phoneValidationMsg");
    if (!msgEl || !phoneInput) return;

    if (!val || val.length === 0) {
      msgEl.textContent = "Enter 10-digit mobile number, or click 'Without Mobile (Guest)'";
      msgEl.className = "input-helper-text";
      phoneInput.classList.remove("input-error");
    } else if (val.length < 10) {
      msgEl.textContent = `⚠️ Exactly 10 digits required (${val.length}/10 entered)`;
      msgEl.className = "input-helper-text error";
      phoneInput.classList.add("input-error");
    } else if (val.length === 10) {
      msgEl.textContent = "✓ Valid 10-digit mobile number";
      msgEl.className = "input-helper-text success";
      phoneInput.classList.remove("input-error");
    }
  },

  showPhoneError(msg) {
    const phoneInput = document.getElementById("wizardCustomerPhone");
    const msgEl = document.getElementById("phoneValidationMsg");
    if (phoneInput) {
      phoneInput.classList.add("input-error");
      phoneInput.focus();
    }
    if (msgEl) {
      msgEl.textContent = msg;
      msgEl.className = "input-helper-text error";
    }
    if (typeof UIController !== "undefined" && UIController.showToast) {
      UIController.showToast(msg, "warning");
    }
  },

  renderWizardSummary() {
    const tableData = State.activeTables[State.checkoutTableId];
    if (!tableData) return;

    const list = document.getElementById("checkoutItemsList");
    const subText = document.getElementById("wizardSubtotalText");
    const discText = document.getElementById("wizardDiscountText");
    const taxText = document.getElementById("wizardTaxText");
    const grandText = document.getElementById("wizardGrandTotalText");

    let html = "";
    (tableData.items || []).forEach(it => {
      const totalQty = it.qty || 1;
      const giftQty = (it.giftQty !== undefined) ? it.giftQty : (it.isGift ? totalQty : 0);
      const chargeableQty = Math.max(0, totalQty - giftQty);
      const itemPrice = it.unitPrice * chargeableQty;
      const addonsText = (it.addons && it.addons.length > 0) ? it.addons.map(a => a.name).join(', ') : '';
      
      let giftBadge = "";
      if (giftQty > 0) {
        if (giftQty >= totalQty) {
          giftBadge = '<span class="gift-badge">GIFT</span>';
        } else {
          giftBadge = `<span class="gift-badge">${giftQty} GIFT</span>`;
        }
      }

      html += `
        <div class="checkout-item-preview">
          <div>
            <span>${it.qty}x ${it.name} ${giftBadge}</span>
            ${it.variantName ? `<div style="font-size: 11px; color: var(--text-dim); margin-top: 2px;">${it.variantName}</div>` : ''}
            ${addonsText ? `<div style="font-size: 11px; color: var(--brand-accent); margin-top: 1px;">+ ${addonsText}</div>` : ''}
          </div>
          <strong>₹${itemPrice.toFixed(2)}</strong>
        </div>
      `;
    });

    if (list) list.innerHTML = html;
    if (subText) subText.textContent = `₹${tableData.subtotal.toFixed(2)}`;
    if (discText) discText.textContent = `- ₹${(tableData.calculatedDiscount || 0).toFixed(2)}`;
    if (taxText) taxText.textContent = `+ ₹${(tableData.calculatedTax || 0).toFixed(2)}`;
    if (grandText) grandText.textContent = `₹${(tableData.grandTotal || 0).toFixed(2)}`;

    const adjustedText = document.getElementById("wizardAdjustedTotalText");
    if (adjustedText) adjustedText.textContent = `₹${(tableData.grandTotal || 0).toFixed(2)}`;
  },

  syncWizardTaxChips(rate) {
    const chips = document.querySelectorAll("#wizardTaxPresetsGrid .tax-preset-chip");
    chips.forEach(chip => {
      const chipRate = parseFloat(chip.dataset.rate);
      chip.classList.toggle("active", rate !== null && !isNaN(rate) && chipRate === rate);
    });
  },

  updateWizardAdjustmentsMath() {
    const tableData = State.activeTables[State.checkoutTableId];
    if (!tableData) return;

    const subtotal = tableData.subtotal || 0;
    const discInput = document.getElementById("wizardDiscountInput");
    const taxInput = document.getElementById("wizardTaxInput");

    const rawDisc = parseFloat(discInput ? discInput.value : 0) || 0;
    const isFlat = this.wizardDiscountMode === "flat";

    let discountAmount = 0;
    if (rawDisc > 0) {
      if (isFlat) {
        discountAmount = rawDisc;
      } else {
        discountAmount = (subtotal * rawDisc) / 100;
      }
    }
    discountAmount = Math.max(0, Math.min(discountAmount, subtotal));

    const taxable = Math.max(0, subtotal - discountAmount);

    let taxRate = 0;
    if (taxInput && taxInput.value !== "") {
      const parsed = parseFloat(taxInput.value);
      taxRate = isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed));
    }
    const taxAmount = (taxable * taxRate) / 100;
    const grandTotal = taxable + taxAmount;

    // Step 2 live calculated badges and texts
    const discCompText = document.getElementById("wizardDiscountComputedText");
    if (discCompText) discCompText.textContent = `- ₹${discountAmount.toFixed(2)}`;

    const taxCompText = document.getElementById("wizardTaxComputedText");
    if (taxCompText) taxCompText.textContent = `+ ₹${taxAmount.toFixed(2)}`;

    const taxBadge = document.getElementById("wizardTaxRateBadge");
    if (taxBadge) taxBadge.textContent = `${taxRate}%`;

    const taxableText = document.getElementById("wizardTaxableTotalText");
    if (taxableText) taxableText.textContent = `₹${taxable.toFixed(2)}`;

    const finalValEl = document.getElementById("wizardAdjustedTotalText");
    if (finalValEl) finalValEl.textContent = `₹${grandTotal.toFixed(2)}`;

    // Left order summary pane live sync
    const leftDisc = document.getElementById("wizardDiscountText");
    if (leftDisc) leftDisc.textContent = `- ₹${discountAmount.toFixed(2)}`;

    const leftTax = document.getElementById("wizardTaxText");
    if (leftTax) leftTax.textContent = `+ ₹${taxAmount.toFixed(2)}`;

    const leftGrand = document.getElementById("wizardGrandTotalText");
    if (leftGrand) leftGrand.textContent = `₹${grandTotal.toFixed(2)}`;
  },

  selectPaymentMethod(method) {
    State.checkoutPayMethod = method;

    const upiBox = document.getElementById("upiQrPreviewBox");
    const splitBox = document.getElementById("splitPaymentBox");

    if (upiBox) upiBox.style.display = method === "upi" ? "flex" : "none";
    if (splitBox) splitBox.style.display = method === "split" ? "block" : "none";

    if (method === "upi") {
      this.generateUpiQrCode();
    } else if (method === "split") {
      this.setupSplitPaymentDefaults();
    }
  },

  prepareStep3Payment() {
    this.selectPaymentMethod(State.checkoutPayMethod || "cash");
  },

  generateUpiQrCode() {
    const tableData = State.activeTables[State.checkoutTableId];
    const amount = (tableData ? tableData.grandTotal : 0).toFixed(2);
    const storeName = encodeURIComponent(State.settings.name || "Restaurant POS");
    const upiString = `upi://pay?pa=restaurant@bank&pn=${storeName}&am=${amount}&cu=INR`;

    const qrImg = document.getElementById("upiQrImage");
    const amountBadge = document.getElementById("upiAmountBadge");

    if (amountBadge) amountBadge.textContent = `₹${amount}`;
    if (qrImg) {
      qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiString)}`;
    }
  },

  setupSplitPaymentDefaults() {
    const tableData = State.activeTables[State.checkoutTableId];
    const total = tableData ? tableData.grandTotal : 0;

    const cashInput = document.getElementById("splitCashInput");
    const upiInput = document.getElementById("splitUpiInput");
    const cardInput = document.getElementById("splitCardInput");

    if (cashInput) cashInput.value = Math.floor(total / 2);
    if (upiInput) upiInput.value = Math.ceil(total / 2);
    if (cardInput) cardInput.value = 0;

    this.recalculateSplitBalance();
  },

  recalculateSplitBalance() {
    const tableData = State.activeTables[State.checkoutTableId];
    const total = tableData ? tableData.grandTotal : 0;

    const cash = parseFloat(document.getElementById("splitCashInput").value) || 0;
    const upi = parseFloat(document.getElementById("splitUpiInput").value) || 0;
    const card = parseFloat(document.getElementById("splitCardInput").value) || 0;

    const sum = cash + upi + card;
    const balance = total - sum;

    State.checkoutSplit = { cash, upi, card };

    const totalEl = document.getElementById("splitTotalText");
    const sumEl = document.getElementById("splitSumText");
    const balEl = document.getElementById("splitBalanceText");

    if (totalEl) totalEl.textContent = `₹${total.toFixed(2)}`;
    if (sumEl) sumEl.textContent = `₹${sum.toFixed(2)}`;
    if (balEl) {
      balEl.textContent = `₹${balance.toFixed(2)}`;
      if (Math.abs(balance) < 0.01) {
        balEl.className = "text-success";
      } else {
        balEl.className = "text-danger";
      }
    }
  },

  finalizeOrder() {
    const tableId = State.checkoutTableId;
    const tableData = State.activeTables[tableId];
    if (!tableData) return;

    // Validate split payment balance
    if (State.checkoutPayMethod === "split") {
      const total = tableData.grandTotal;
      const sum = State.checkoutSplit.cash + State.checkoutSplit.upi + State.checkoutSplit.card;
      if (Math.abs(total - sum) > 0.01) {
        alert(`Split amounts sum (₹${sum.toFixed(2)}) must exactly equal the total bill (₹${total.toFixed(2)}).`);
        return;
      }
    }

    const defaultFooter = (State.settings && State.settings.receipt_footer) ? State.settings.receipt_footer : "Thank You, Visit Again!";
    const noteInput = document.getElementById("wizardBillNote");
    const custNotes = (noteInput && noteInput.value.trim()) ? noteInput.value.trim() : defaultFooter;
    const opNoteInput = document.getElementById("wizardOperatorNote");
    const opNotes = (opNoteInput && opNoteInput.value.trim()) ? opNoteInput.value.trim() : "";
    const orderNotes = this.serializeOrderNotes(custNotes, opNotes);
    const orderNumber = `INV-${Date.now().toString().slice(-6)}`;

    // Build finalized order record (clone items to guarantee archive immutability)
    const finalizedOrder = {
      id: `ord_${Date.now()}`,
      order_number: orderNumber,
      table_id: tableId,
      table_name: State.activeTableObj ? State.activeTableObj.name : (tableData.tableName || tableId),
      order_type: tableData.orderType || "dine-in",
      customer_phone: State.checkoutCustomerPhone || "Guest",
      items: JSON.parse(JSON.stringify(tableData.items || [])),
      subtotal: tableData.subtotal || 0,
      discount: tableData.calculatedDiscount || 0,
      tax: tableData.calculatedTax || 0,
      grand_total: tableData.grandTotal || 0,
      payment_mode: State.checkoutPayMethod,
      payment_split: State.checkoutPayMethod === "split" ? { ...State.checkoutSplit } : null,
      status: "settled",
      is_voided: false,
      notes: orderNotes,
      created_at: new Date().toISOString()
    };

    State.lastFinalizedOrder = finalizedOrder;

    // Archive order
    StorageController.pushOrderArchive(finalizedOrder);

    // Immediately settle and reset the table, kitchen box, and all related floor / live table infos
    this.settleAndReleaseTable(tableId);

    // Update Step 4 success description
    const descEl = document.getElementById("successOrderSummaryText");
    if (descEl) {
      descEl.textContent = `Invoice #${orderNumber} settled for ₹${finalizedOrder.grand_total.toFixed(2)} via ${finalizedOrder.payment_mode.toUpperCase()}.`;
    }

    // Update Step 4 structured confirmation metadata
    const invTag = document.getElementById("successInvoiceTag");
    if (invTag) invTag.textContent = `#${orderNumber}`;

    const tblTag = document.getElementById("successTableTag");
    if (tblTag) tblTag.textContent = finalizedOrder.table_name || 'Counter';

    const amtTag = document.getElementById("successAmountTag");
    if (amtTag) amtTag.textContent = `₹${finalizedOrder.grand_total.toFixed(2)}`;

    const modeTag = document.getElementById("successPayModeTag");
    if (modeTag) modeTag.textContent = (finalizedOrder.payment_mode || 'CASH').toUpperCase();

    const reopenLabel = document.getElementById("reopenTableLabel");
    if (reopenLabel) {
      reopenLabel.textContent = `Re-Seat ${finalizedOrder.table_name || 'Same Table'}`;
    }

    // Advance to Step 4
    this.goToStep(4);
  },

  openThermalReceiptPreview(isMerchantCopy = false) {
    const order = State.lastFinalizedOrder;
    if (!order) return;

    const container = document.getElementById("receiptPaperContainer");
    if (!container) return;

    const modalTitle = document.querySelector("#modalReceiptPreview .modal-title");
    if (modalTitle) {
      modalTitle.textContent = isMerchantCopy ? "Receipt Preview (Merchant Copy)" : "Receipt Preview";
    }

    let itemsHtml = "";
    (order.items || []).forEach(it => {
      const totalQty = it.qty || 1;
      const giftQty = (it.giftQty !== undefined) ? it.giftQty : (it.isGift ? totalQty : 0);
      const chargeableQty = Math.max(0, totalQty - giftQty);
      const price = it.unitPrice * chargeableQty;
      const addonsText = (it.addons && it.addons.length > 0) ? it.addons.map(a => a.name).join(', ') : '';
      let giftNote = "";
      if (giftQty > 0) {
        giftNote = giftQty >= totalQty ? '(GIFT)' : `(${giftQty} GIFT)`;
      }
      itemsHtml += `
        <tr>
          <td>
            <div><strong>${it.qty}x ${it.name}</strong> ${giftNote}</div>
            ${it.variantName ? `<div style="font-size: 10px; color: #444; padding-left: 6px;">${it.variantName}</div>` : ''}
            ${addonsText ? `<div style="font-size: 10px; color: #444; padding-left: 6px;">+ ${addonsText}</div>` : ''}
          </td>
          <td class="text-right" style="vertical-align: top;">₹${price.toFixed(2)}</td>
        </tr>
      `;
    });

    const isVoided = !!(order.is_voided || order.status === "voided");
    const voidStampHtml = isVoided ? `
      <div class="receipt-void-stamp">
        *** VOID TRANSACTION ***
        <div style="font-size: 11px; margin-top: 2px;">REASON: ${(order.void_reason || 'CANCELLED').toUpperCase()}</div>
        ${order.voided_at ? `<div style="font-size: 10px;">VOIDED: ${new Date(order.voided_at).toLocaleString()}</div>` : ''}
      </div>
    ` : '';

    const parsedNotes = this.parseOrderNotes(order.notes);

    let docTypeBadge = isVoided ? 'VOIDED INVOICE' : 'TAX INVOICE';
    let merchantAuditBlock = '';
    let footerSection = '';

    if (isMerchantCopy) {
      docTypeBadge = '*** MERCHANT COPY / STORE RECORD ***';
      if (parsedNotes.operatorNote) {
        merchantAuditBlock = `
          <div class="receipt-divider"></div>
          <div style="font-size: 11px; text-align: left; background: #f2f2f2; padding: 6px 8px; border: 1px dashed #666; border-radius: 4px; margin: 6px 0;">
            <strong style="color: #000;">🔒 Internal Operator Remark:</strong><br>
            <span style="color: #222;">"${parsedNotes.operatorNote}"</span>
          </div>
        `;
      }
      footerSection = `
        <div style="margin-top: 14px; text-align: left; font-size: 10px; color: #222;">
          <div>Settled via: <strong>${(order.payment_mode || 'CASH').toUpperCase()}</strong></div>
          <div style="margin-top: 18px; border-top: 1px dashed #000; padding-top: 4px; display: flex; justify-content: space-between;">
            <span>Cashier / Staff Sign</span>
            <span>Audit Verified</span>
          </div>
        </div>
      `;
    } else {
      footerSection = `
        <div class="receipt-footer-text">
          ${parsedNotes.customerNote || (State.settings && State.settings.receipt_footer) || 'Thank You, Visit Again!'}
        </div>
        <p style="margin: 4px 0 0 0; font-size: 9px; color: #555; text-align: center;">GST Inclusive · Computer Generated Receipt</p>
      `;
    }

    container.innerHTML = `
      <div class="receipt-header">
        <div class="receipt-brand-name">${State.settings.name || 'Restaurant POS'}</div>
        <div>${State.settings.address || ''}</div>
        <div>Phone: ${State.settings.phone || ''}</div>
        <div class="receipt-divider"></div>
        ${voidStampHtml}
        <div><strong>${docTypeBadge}</strong></div>
        <div>Invoice: ${order.order_number}</div>
        <div>Table: ${order.table_name} (${(order.order_type || 'dine-in').toUpperCase()})</div>
        <div>Date: ${new Date(order.created_at).toLocaleString()}</div>
        <div>Customer: ${order.customer_phone}</div>
      </div>
      <div class="receipt-divider"></div>
      <table class="receipt-table">
        <thead>
          <tr>
            <th>Item</th>
            <th class="text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>
      <div class="receipt-divider"></div>
      <table class="receipt-table">
        <tr>
          <td>Subtotal:</td>
          <td class="text-right">₹${order.subtotal.toFixed(2)}</td>
        </tr>
        <tr>
          <td>Discount:</td>
          <td class="text-right">- ₹${order.discount.toFixed(2)}</td>
        </tr>
        <tr>
          <td>GST / Tax:</td>
          <td class="text-right">+ ₹${order.tax.toFixed(2)}</td>
        </tr>
        <tr>
          <td><strong>GRAND TOTAL:</strong></td>
          <td class="text-right"><strong>₹${order.grand_total.toFixed(2)}</strong></td>
        </tr>
        <tr>
          <td>Payment Mode:</td>
          <td class="text-right">${(order.payment_mode || 'CASH').toUpperCase()}</td>
        </tr>
      </table>
      ${merchantAuditBlock}
      <div class="receipt-divider"></div>
      ${footerSection}
    `;

    UIController.openModal("modalReceiptPreview");
  },

  triggerInstantThermalPrint() {
    const order = State.lastFinalizedOrder;
    if (!order) return;
    this.openThermalReceiptPreview(false);
    if (State.printerName) {
      this.triggerBluetoothEscPos();
    } else {
      window.print();
    }
  },

  sendWhatsAppReceipt() {
    const order = State.lastFinalizedOrder;
    if (!order) return;
    let phone = (order.customer_phone || "").replace(/\D/g, "");
    if (phone.length !== 10) {
      const promptPhone = prompt("Enter customer 10-digit WhatsApp mobile number:", "");
      if (!promptPhone) return;
      phone = promptPhone.replace(/\D/g, "").slice(0, 10);
      if (phone.length !== 10) {
        alert("Please enter a valid 10-digit mobile number.");
        return;
      }
    }

    const restName = State.settings.name || "Restaurant POS";
    const parsedNotes = this.parseOrderNotes(order.notes);
    let text = `🧾 *${restName}*\n`;
    if (State.settings.address) text += `${State.settings.address}\n`;
    text += `--------------------------------\n`;
    text += `*Tax Invoice:* ${order.order_number}\n`;
    text += `*Table:* ${order.table_name} (${(order.order_type || 'dine-in').toUpperCase()})\n`;
    text += `*Date:* ${new Date(order.created_at).toLocaleString()}\n`;
    text += `*Customer:* ${phone}\n`;
    text += `--------------------------------\n`;
    (order.items || []).forEach(it => {
      const qty = it.qty || 1;
      const price = (it.unitPrice * qty).toFixed(2);
      text += `${qty}x ${it.name}${it.variantName ? ` (${it.variantName})` : ''} - ₹${price}\n`;
    });
    text += `--------------------------------\n`;
    text += `*Subtotal:* ₹${(order.subtotal || 0).toFixed(2)}\n`;
    if (order.discount > 0) text += `*Discount:* -₹${order.discount.toFixed(2)}\n`;
    if (order.tax > 0) text += `*Tax / GST:* +₹${order.tax.toFixed(2)}\n`;
    text += `*GRAND TOTAL: ₹${(order.grand_total || 0).toFixed(2)}*\n`;
    text += `*Payment:* ${(order.payment_mode || "Cash").toUpperCase()}\n`;
    text += `--------------------------------\n`;
    text += `${parsedNotes.customerNote || State.settings.receipt_footer || 'Thank You, Visit Again!'}\n`;

    const encoded = encodeURIComponent(text);
    window.open(`https://wa.me/91${phone}?text=${encoded}`, "_blank");
  },

  viewSettledOrderInEntries() {
    const order = State.lastFinalizedOrder;
    if (!order) return;
    this.finishAndReleaseTable();
    if (typeof UIController !== "undefined" && UIController.switchPage) {
      UIController.switchPage("entries");
    }
    setTimeout(() => {
      if (typeof EntriesController !== "undefined" && EntriesController.openOrderDetails) {
        EntriesController.openOrderDetails(order.id);
      }
    }, 120);
  },

  reopenOrderOnSameTable() {
    const order = State.lastFinalizedOrder;
    const tableId = (order && order.table_id) || State.checkoutTableId;
    if (!tableId) {
      this.finishAndReleaseTable();
      return;
    }
    this.finishAndReleaseTable();
    setTimeout(() => {
      if (typeof PosController !== "undefined" && PosController.openTableOrderTerminal) {
        PosController.openTableOrderTerminal(tableId);
      }
    }, 80);
  },

  triggerBluetoothEscPos() {
    if (State.printerName) {
      alert(`Print job sent to paired Bluetooth printer: "${State.printerName}".`);
    } else {
      UIController.handleBluetoothPrinterPairing();
    }
  },

  settleAndReleaseTable(tableId) {
    if (!tableId) return;

    // 1. Capture table name for matching tickets if needed
    const tableData = State.activeTables ? State.activeTables[tableId] : null;
    const tableName = (tableData && (tableData.tableName || tableData.name)) || 
                      (State.activeTableObj ? State.activeTableObj.name : null);

    // 2. Delete and reset active table record
    if (State.activeTables && State.activeTables[tableId]) {
      delete State.activeTables[tableId];
    }
    if (typeof StorageController !== "undefined" && StorageController.pushActiveTables) {
      StorageController.pushActiveTables(null, tableId, { immediate: true });
    }

    // 3. Clear active table selection pointer if pointing to this table
    if (String(State.activeTableId) === String(tableId)) {
      State.activeTableId = null;
      State.activeTableObj = null;
    }

    // 4. Reset & settle Kitchen Box (KDS tickets) for this respected table
    const tickets = (State.kitchenTickets || []).filter(t => {
      const matchId = String(t.table_id || t.tableId) === String(tableId);
      const matchName = tableName && t.table_name && String(t.table_name).trim().toLowerCase() === String(tableName).trim().toLowerCase();
      return (matchId || matchName);
    });

    tickets.forEach(ticket => {
      // Remove ticket from local state so it is no longer tracked in memory
      State.kitchenTickets = (State.kitchenTickets || []).filter(t => t.id !== ticket.id);

      // Propagate deletion to Supabase and other connected client terminals
      if (typeof StorageController !== "undefined" && StorageController.pushKitchenTickets) {
        StorageController.pushKitchenTickets(null, ticket.id, { immediate: true });
      }
    });

    if (tickets.length > 0 && typeof StorageController !== "undefined" && StorageController.saveLocal) {
      StorageController.saveLocal("kitchen_tickets", State.kitchenTickets);
    }

    // 5. Update Kitchen Display Screen (KDS) immediately so kitchen box disappears
    if (typeof KitchenController !== "undefined" && KitchenController.renderKds) {
      KitchenController.renderKds();
    }

    // 6. Update POS Floor Table Grid, Live Timers & Ready Food Beacon
    if (typeof PosController !== "undefined") {
      PosController.renderTableGrid();
      PosController.updateReadyFoodBadge();

      // Refresh Live Occupied Tables modal if open
      const modalLive = document.getElementById("modalLiveTables");
      if (modalLive && modalLive.classList && modalLive.classList.contains("active")) {
        PosController.openLiveTablesModal();
      }

      // If user is currently in order view, reset cart display
      if (State.posView === "order") {
        PosController.renderCart();
      }
    }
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
if (typeof window !== "undefined") {
  window.CheckoutWizardController = CheckoutWizardController;
}
