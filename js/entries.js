// --------------------------------------------------------------------------
// 10. ENTRIES & SALES JOURNAL CONTROLLER
// --------------------------------------------------------------------------
const EntriesController = {
  // Current filtering state
  searchQuery: "",
  statusFilter: "active", // 'active', 'voided', 'all'
  dateFilter: "all", // 'all', 'today', 'yesterday', or specific YYYY-MM-DD
  paymentFilter: "all", // 'all', 'cash', 'upi', 'card', 'split'
  pageSize: 50,
  currentPage: 1,

  // Pending authorization callback
  pendingAuthAction: null,
  activeSelectedOrderId: null,

  init() {
    // 0. Status Filter Segmented Buttons (Active vs Voided vs All)
    document.querySelectorAll("#entriesStatusPills .subnav-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#entriesStatusPills .subnav-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.statusFilter = btn.dataset.status || "active";
        this.currentPage = 1;
        this.renderEntriesView();
      });
    });

    // 1. Search input with debounce (300ms)
    let debounceTimer = null;
    const searchInput = document.getElementById("entriesSearchInput");
    const clearSearchBtn = document.getElementById("btnClearEntriesSearch");

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const val = e.target.value;
        if (clearSearchBtn) clearSearchBtn.style.display = val ? "block" : "none";
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          this.searchQuery = val.trim().toLowerCase();
          this.currentPage = 1;
          this.renderEntriesView();
        }, 300);
      });
    }

    if (clearSearchBtn) {
      clearSearchBtn.addEventListener("click", () => {
        if (searchInput) searchInput.value = "";
        clearSearchBtn.style.display = "none";
        this.searchQuery = "";
        this.currentPage = 1;
        this.renderEntriesView();
      });
    }

    // 2. Date Filter Segmented Buttons
    document.querySelectorAll("#entriesDatePills .subnav-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#entriesDatePills .subnav-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.dateFilter = btn.dataset.date;
        const picker = document.getElementById("entriesDatePicker");
        if (picker) picker.value = "";
        this.currentPage = 1;
        this.renderEntriesView();
      });
    });

    // 3. Custom Date Picker Input
    const datePicker = document.getElementById("entriesDatePicker");
    if (datePicker) {
      datePicker.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val) {
          document.querySelectorAll("#entriesDatePills .subnav-btn").forEach(b => b.classList.remove("active"));
          this.dateFilter = val; // exact YYYY-MM-DD
          this.currentPage = 1;
          this.renderEntriesView();
        }
      });
    }

    // 4. Payment Mode Filter Dropdown
    const paySelect = document.getElementById("entriesPaymentFilter");
    if (paySelect) {
      paySelect.addEventListener("change", (e) => {
        this.paymentFilter = e.target.value;
        this.currentPage = 1;
        this.renderEntriesView();
      });
    }

    // 5. Reset Filters Button
    const btnReset = document.getElementById("btnResetEntriesFilters");
    if (btnReset) {
      btnReset.addEventListener("click", () => {
        this.resetFilters();
      });
    }

    // 6. Pagination "Load More" Button
    const btnLoadMore = document.getElementById("btnLoadMoreEntries");
    if (btnLoadMore) {
      btnLoadMore.addEventListener("click", () => {
        this.currentPage++;
        this.renderEntriesView();
      });
    }

    // 7. Modals Event Listeners:
    // Re-print from Order Details
    const btnReprint = document.getElementById("btnReprintFromDetails");
    if (btnReprint) {
      btnReprint.addEventListener("click", () => {
        const order = State.ordersHistory.find(o => String(o.id) === String(this.activeSelectedOrderId)) ||
                      State.voidedOrders.find(o => String(o.id) === String(this.activeSelectedOrderId));
        if (order) {
          State.lastFinalizedOrder = order;
          CheckoutWizardController.openThermalReceiptPreview();
        }
      });
    }

    // Void from Order Details
    const btnVoidDetails = document.getElementById("btnVoidFromDetails");
    if (btnVoidDetails) {
      btnVoidDetails.addEventListener("click", () => {
        if (!this.activeSelectedOrderId) return;
        const orderId = this.activeSelectedOrderId;
        const order = (State.ordersHistory || []).find(o => String(o.id) === String(orderId));
        const orderNum = order ? (order.order_number || `#${order.id}`) : "this order";
        this.promptPasswordAuth(() => this.openVoidOrderModal(orderId), {
          title: "Authorize Order Void",
          description: `Voiding order ${orderNum} requires the administrative passcode.`,
          submitText: "Authorize Void"
        });
      });
    }

    // Restore from Order Details
    const btnRestoreDetails = document.getElementById("btnRestoreFromDetails");
    if (btnRestoreDetails) {
      btnRestoreDetails.addEventListener("click", () => {
        if (!this.activeSelectedOrderId) return;
        const orderId = this.activeSelectedOrderId;
        this.confirmRestoreOrder(orderId);
      });
    }

    // Password verification form for Edit, Void & Restore
    const formAuth = document.getElementById("formEntryAuth");
    if (formAuth) {
      formAuth.addEventListener("submit", (e) => {
        e.preventDefault();
        const pwdInput = document.getElementById("entryAuthPassword");
        const errorBadge = document.getElementById("entryAuthErrorBadge");
        const entered = (pwdInput.value || "").trim();

        if (entered === (State.settings.admin_password || "1234")) {
          UIController.closeModal("modalEntryAuth");
          if (errorBadge) errorBadge.style.display = "none";
          if (typeof this.pendingAuthAction === "function") {
            const action = this.pendingAuthAction;
            this.pendingAuthAction = null;
            action();
          }
        } else {
          if (errorBadge) {
            errorBadge.style.display = "block";
            errorBadge.textContent = "Incorrect passcode. Please try again.";
          }
        }
      });
    }

    // Clear pendingAuthAction when auth modal is closed/cancelled
    document.querySelectorAll('[data-close="modalEntryAuth"]').forEach(btn => {
      btn.addEventListener("click", () => {
        this.pendingAuthAction = null;
        const errBadge = document.getElementById("entryAuthErrorBadge");
        if (errBadge) errBadge.style.display = "none";
      });
    });

    const authBackdrop = document.getElementById("modalEntryAuth");
    if (authBackdrop) {
      authBackdrop.addEventListener("click", (e) => {
        if (e.target === authBackdrop) {
          this.pendingAuthAction = null;
          const errBadge = document.getElementById("entryAuthErrorBadge");
          if (errBadge) errBadge.style.display = "none";
        }
      });
    }

    // Toggle eye for auth password
    const eyeBtn = document.getElementById("btnToggleEntryAuthEye");
    if (eyeBtn) {
      eyeBtn.addEventListener("click", () => {
        const inp = document.getElementById("entryAuthPassword");
        if (inp) inp.type = inp.type === "password" ? "text" : "password";
      });
    }

    // Edit Order Form Submission & Phone Validation
    const editPhoneEl = document.getElementById("editCustomerPhone");
    if (editPhoneEl) {
      editPhoneEl.addEventListener("keydown", (e) => {
        const allowedNavKeys = [
          "Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Escape", "Home", "End"
        ];
        if (allowedNavKeys.includes(e.key) || e.ctrlKey || e.metaKey) return;
        const cur = editPhoneEl.value.trim().toLowerCase();
        if (cur === "guest") return;
        if (!/^\d$/.test(e.key)) {
          e.preventDefault();
          return;
        }
        const selLen = (editPhoneEl.selectionEnd || 0) - (editPhoneEl.selectionStart || 0);
        if (editPhoneEl.value.replace(/\D/g, "").length >= 10 && selLen === 0) {
          e.preventDefault();
        }
      });
      editPhoneEl.addEventListener("input", (e) => {
        const cur = e.target.value.trim();
        if (cur.toLowerCase() !== "guest") {
          e.target.value = cur.replace(/\D/g, "").slice(0, 10);
        }
      });
      editPhoneEl.addEventListener("paste", (e) => {
        const cur = editPhoneEl.value.trim().toLowerCase();
        if (cur === "guest") return;
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData("text") || "";
        const cleanDigits = pasted.replace(/\D/g, "").slice(0, 10);
        editPhoneEl.value = cleanDigits;
      });
    }

    const formEdit = document.getElementById("formEditOrder");
    if (formEdit) {
      formEdit.addEventListener("submit", (e) => {
        e.preventDefault();
        this.saveEditedOrder();
      });
    }

    // Live adjustments recalculation in Edit Order Modal
    const editDisc = document.getElementById("editDiscountInput");
    const editTax = document.getElementById("editTaxRateInput");
    if (editDisc && editTax) {
      const updateEditMath = () => {
        const order = State.ordersHistory.find(o => String(o.id) === String(this.activeSelectedOrderId));
        if (!order) return;
        const sub = order.subtotal || 0;
        const disc = parseFloat(editDisc.value) || 0;
        const taxRate = parseFloat(editTax.value) || 0;
        const netAfterDisc = Math.max(0, sub - disc);
        const taxVal = (netAfterDisc * taxRate) / 100;
        const grand = netAfterDisc + taxVal;
        const totalEl = document.getElementById("editOrderRecalculatedTotal");
        if (totalEl) totalEl.textContent = `₹${grand.toFixed(2)}`;
      };
      editDisc.addEventListener("input", updateEditMath);
      editTax.addEventListener("input", updateEditMath);
    }

    // Void Order Form Submission
    const formVoid = document.getElementById("formVoidOrder");
    if (formVoid) {
      formVoid.addEventListener("submit", (e) => {
        e.preventDefault();
        this.confirmVoidOrder();
      });
    }
  },

  resetFilters() {
    this.searchQuery = "";
    this.statusFilter = "active";
    this.dateFilter = "all";
    this.paymentFilter = "all";
    this.currentPage = 1;

    const sInp = document.getElementById("entriesSearchInput");
    if (sInp) sInp.value = "";
    const clrBtn = document.getElementById("btnClearEntriesSearch");
    if (clrBtn) clrBtn.style.display = "none";

    document.querySelectorAll("#entriesStatusPills .subnav-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.status === "active");
    });

    document.querySelectorAll("#entriesDatePills .subnav-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.date === "all");
    });

    const picker = document.getElementById("entriesDatePicker");
    if (picker) picker.value = "";

    const paySel = document.getElementById("entriesPaymentFilter");
    if (paySel) paySel.value = "all";

    this.renderEntriesView();
  },

  getFilteredOrders() {
    let list = [];
    if (this.statusFilter === "voided") {
      list = [...State.voidedOrders];
    } else if (this.statusFilter === "all") {
      list = [...State.ordersHistory, ...State.voidedOrders].sort((a, b) => {
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
    } else {
      // Default: 'active'
      list = [...State.ordersHistory];
    }

    // 1. Text Search Filter (phone or order_number or table)
    if (this.searchQuery) {
      list = list.filter(o => {
        const phoneMatch = o.customer_phone && o.customer_phone.toLowerCase().includes(this.searchQuery);
        const orderMatch = o.order_number && o.order_number.toLowerCase().includes(this.searchQuery);
        const tableMatch = o.table_name && o.table_name.toLowerCase().includes(this.searchQuery);
        const notesMatch = o.notes && o.notes.toLowerCase().includes(this.searchQuery);
        return phoneMatch || orderMatch || tableMatch || notesMatch;
      });
    }

    // 2. Date Filter
    if (this.dateFilter !== "all") {
      const todayStr = new Date().toISOString().slice(0, 10);
      const yesterdayDate = new Date(Date.now() - 24 * 3600 * 1000);
      const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

      list = list.filter(o => {
        if (!o.created_at) return false;
        const orderDateStr = new Date(o.created_at).toISOString().slice(0, 10);
        if (this.dateFilter === "today") {
          return orderDateStr === todayStr;
        } else if (this.dateFilter === "yesterday") {
          return orderDateStr === yesterdayStr;
        } else {
          // Specific custom date YYYY-MM-DD
          return orderDateStr === this.dateFilter;
        }
      });
    }

    // 3. Payment Mode Filter
    if (this.paymentFilter !== "all") {
      list = list.filter(o => o.payment_mode === this.paymentFilter);
    }

    return list;
  },

  renderEntriesView() {
    const filteredOrders = this.getFilteredOrders();
    this.renderKpis(filteredOrders);
    this.renderTableAndCards(filteredOrders);

    // Update Counter pill
    const countPill = document.getElementById("entriesCountPill");
    if (countPill) {
      const modeLabel = this.statusFilter === "voided" ? "voided orders" : (this.statusFilter === "all" ? "total records" : "active orders");
      countPill.textContent = `Showing ${Math.min(this.currentPage * this.pageSize, filteredOrders.length)} of ${filteredOrders.length} ${modeLabel}`;
    }

    // Update Voided count chip in toolbar
    const voidedCount = (State.voidedOrders || []).length;
    const voidChip = document.getElementById("entriesVoidedCountChip");
    if (voidChip) {
      if (voidedCount > 0) {
        voidChip.textContent = voidedCount;
        voidChip.style.display = "inline-flex";
      } else {
        voidChip.style.display = "none";
      }
    }
  },

  renderKpis(orders) {
    const totalRevEl = document.getElementById("kpiTotalRevenue");
    const countEl = document.getElementById("kpiOrderCount");
    const abvEl = document.getElementById("kpiAbvValue");
    const cashEl = document.getElementById("kpiSplitCash");
    const upiEl = document.getElementById("kpiSplitUpi");
    const cardEl = document.getElementById("kpiSplitCard");

    // Dynamic KPI card labels based on statusFilter
    const kpiCards = document.querySelectorAll("#entriesKpiStrip .kpi-card");
    if (kpiCards.length >= 4) {
      const lbl1 = kpiCards[0].querySelector(".kpi-label");
      const sub1 = kpiCards[0].querySelector(".kpi-subtext");
      const lbl2 = kpiCards[1].querySelector(".kpi-label");
      const sub2 = kpiCards[1].querySelector(".kpi-subtext");
      const lbl3 = kpiCards[2].querySelector(".kpi-label");
      const sub3 = kpiCards[2].querySelector(".kpi-subtext");
      const sub4 = kpiCards[3].querySelector(".kpi-subtext");

      if (this.statusFilter === "voided") {
        if (lbl1) lbl1.textContent = "Total Voided Value";
        if (sub1) sub1.textContent = "Soft-deleted cancellation total";
        if (lbl2) lbl2.textContent = "Voided Invoices";
        if (sub2) sub2.textContent = "Archived void transactions";
        if (lbl3) lbl3.textContent = "Average Void Size";
        if (sub3) sub3.textContent = "Voided value ÷ Invoices";
        if (sub4) sub4.textContent = "Original intended payments";
        if (totalRevEl) totalRevEl.style.color = "var(--color-danger)";
      } else if (this.statusFilter === "all") {
        if (lbl1) lbl1.textContent = "Gross Recorded Volume";
        if (sub1) sub1.textContent = "All orders combined (active + voided)";
        if (lbl2) lbl2.textContent = "Total Transactions";
        if (sub2) sub2.textContent = "All recorded receipts";
        if (lbl3) lbl3.textContent = "Average Bill Value";
        if (sub3) sub3.textContent = "Gross Volume ÷ Total Count";
        if (sub4) sub4.textContent = "Overall recorded modes";
        if (totalRevEl) totalRevEl.style.color = "";
      } else {
        if (lbl1) lbl1.textContent = "Total Revenue";
        if (sub1) sub1.textContent = "Filtered sales volume";
        if (lbl2) lbl2.textContent = "Transactions Count";
        if (sub2) sub2.textContent = "Settled invoices";
        if (lbl3) lbl3.textContent = "Average Bill Value";
        if (sub3) sub3.textContent = "Total Revenue ÷ Orders";
        if (sub4) sub4.textContent = "Real-time collections breakdown";
        if (totalRevEl) totalRevEl.style.color = "";
      }
    }

    const count = orders.length;
    let totalRevenue = 0;
    let cashSum = 0;
    let upiSum = 0;
    let cardSum = 0;

    orders.forEach(o => {
      const gTotal = o.grand_total || 0;
      totalRevenue += gTotal;

      if (o.payment_mode === "cash") {
        cashSum += gTotal;
      } else if (o.payment_mode === "upi") {
        upiSum += gTotal;
      } else if (o.payment_mode === "card") {
        cardSum += gTotal;
      } else if (o.payment_mode === "split" && o.payment_split) {
        cashSum += o.payment_split.cash || 0;
        upiSum += o.payment_split.upi || 0;
        cardSum += o.payment_split.card || 0;
      }
    });

    const abv = count > 0 ? totalRevenue / count : 0;

    if (totalRevEl) totalRevEl.textContent = `₹${totalRevenue.toFixed(2)}`;
    if (countEl) countEl.textContent = `${count} Order${count === 1 ? '' : 's'}`;
    if (abvEl) abvEl.textContent = `₹${abv.toFixed(2)}`;
    if (cashEl) cashEl.textContent = `₹${cashSum.toFixed(0)}`;
    if (upiEl) upiEl.textContent = `₹${upiSum.toFixed(0)}`;
    if (cardEl) cardEl.textContent = `₹${cardSum.toFixed(0)}`;
  },

  renderTableAndCards(orders) {
    const tableBody = document.getElementById("entriesTableBody");
    const mobileWrap = document.getElementById("entriesMobileCardsWrap");
    const emptyBox = document.getElementById("entriesEmptyPlaceholder");
    const paginationBar = document.getElementById("entriesPaginationBar");
    const desktopTableWrap = document.getElementById("entriesDesktopTableWrap");

    if (orders.length === 0) {
      if (tableBody) tableBody.innerHTML = "";
      if (mobileWrap) mobileWrap.innerHTML = "";
      if (desktopTableWrap) desktopTableWrap.style.display = "none";
      if (emptyBox) emptyBox.style.display = "flex";
      if (paginationBar) paginationBar.style.display = "none";
      return;
    }

    if (desktopTableWrap) desktopTableWrap.style.display = "block";
    if (emptyBox) emptyBox.style.display = "none";

    const visibleCount = this.currentPage * this.pageSize;
    const pagedOrders = orders.slice(0, visibleCount);

    // 1. Build Desktop Table Rows
    let tableHtml = "";
    pagedOrders.forEach(o => {
      const isOrderVoided = !!(o.is_voided || o.status === "voided");
      const dateObj = new Date(o.created_at || Date.now());
      const dateFormatted = dateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const timeFormatted = dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

      const itemsSummary = (o.items || []).map(it => `${it.qty}x ${it.name}`).join(", ");
      const paymentBadgeClass = `badge-payment ${o.payment_mode || 'cash'}`;
      const paymentBadgeText = this.formatPaymentBadge(o.payment_mode);

      tableHtml += `
        <tr data-order-id="${o.id}" class="${isOrderVoided ? 'row-voided' : ''}">
          <td>
            <div style="display: flex; align-items: center; gap: 6px;">
              <span>${isOrderVoided ? '🚫' : '📱'}</span>
              <strong>${o.customer_phone || 'Guest'}</strong>
            </div>
          </td>
          <td>
            <div style="display: flex; flex-direction: column;">
              <span style="font-weight: 600; color: var(--text-primary);">${dateFormatted}</span>
              <span style="font-size: 11px; color: var(--text-dim);">${timeFormatted}</span>
            </div>
          </td>
          <td>
            <div style="display: flex; flex-direction: column;">
              <span class="tag-pill ${isOrderVoided ? 'tag-pill-voided' : ''}" style="font-weight: 700;">${o.order_number}</span>
              <span style="font-size: 11px; color: var(--text-dim); margin-top: 3px;">${o.table_name || 'Counter'}</span>
              ${isOrderVoided ? `<span class="void-reason-label" title="${o.void_reason || 'Cancelled'}">Reason: ${o.void_reason || 'Voided'}</span>` : ''}
            </div>
          </td>
          <td>
            ${isOrderVoided ? `
              <div class="voided-amount-tag">
                <s>₹${(o.grand_total || 0).toFixed(2)}</s>
                <span class="badge-status-voided">VOIDED</span>
              </div>
            ` : `
              <strong style="font-size: 14px; color: var(--text-primary);">₹${(o.grand_total || 0).toFixed(2)}</strong>
            `}
          </td>
          <td>
            <span class="${paymentBadgeClass}">${paymentBadgeText}</span>
          </td>
          <td>
            <span class="items-summary-text" title="${itemsSummary}">${itemsSummary}</span>
          </td>
          <td>
            <div class="entry-actions-wrap">
              <button type="button" class="btn btn-secondary btn-sm btn-view-entry" data-id="${o.id}" title="View Details">
                👁️ View
              </button>
              ${isOrderVoided ? `
                <button type="button" class="btn btn-ghost btn-sm btn-restore-entry" data-id="${o.id}" title="Restore Voided Order" style="color: var(--color-success); font-weight: 600;">
                  ↩️ Restore
                </button>
              ` : `
                <button type="button" class="btn btn-ghost btn-sm btn-edit-entry" data-id="${o.id}" title="Edit (Password Required)">
                  ✏️
                </button>
                <button type="button" class="btn btn-ghost btn-sm btn-void-entry" data-id="${o.id}" title="Void (Password Required)" style="color: var(--color-danger);">
                  🗑️
                </button>
              `}
            </div>
          </td>
        </tr>
      `;
    });

    if (tableBody) tableBody.innerHTML = tableHtml;

    // 2. Build Mobile Cards List (<768px)
    let mobileHtml = "";
    pagedOrders.forEach(o => {
      const isOrderVoided = !!(o.is_voided || o.status === "voided");
      const dateObj = new Date(o.created_at || Date.now());
      const dateFormatted = dateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      const timeFormatted = dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      const itemsSummary = (o.items || []).map(it => `${it.qty}x ${it.name}`).join(", ");
      const paymentBadgeClass = `badge-payment ${o.payment_mode || 'cash'}`;
      const paymentBadgeText = this.formatPaymentBadge(o.payment_mode);

      mobileHtml += `
        <div class="entry-mobile-card ${isOrderVoided ? 'card-voided' : ''}" data-order-id="${o.id}">
          <div class="entry-mobile-top">
            <span class="orange-badge ${isOrderVoided ? 'badge-voided-orange' : ''}">${o.order_number}</span>
            <span style="font-size: 12px; color: var(--text-dim);">${dateFormatted}, ${timeFormatted}</span>
          </div>
          <div class="entry-mobile-middle">
            <div>
              <span style="font-size: 13px; font-weight: 700; color: var(--text-primary);">${isOrderVoided ? '🚫' : '📱'} ${o.customer_phone || 'Guest'}</span>
              <p style="font-size: 12px; color: var(--text-dim); margin-top: 2px;">${o.table_name || 'Floor'}</p>
              ${isOrderVoided ? `<span class="void-reason-label" style="font-size: 11px;">Reason: ${o.void_reason || 'Voided'}</span>` : ''}
            </div>
            <div style="text-align: right;">
              ${isOrderVoided ? `
                <div class="voided-amount-tag" style="justify-content: flex-end;">
                  <s>₹${(o.grand_total || 0).toFixed(2)}</s>
                  <span class="badge-status-voided">VOIDED</span>
                </div>
              ` : `
                <span class="entry-mobile-amount">₹${(o.grand_total || 0).toFixed(2)}</span>
              `}
              <div style="margin-top: 4px;"><span class="${paymentBadgeClass}">${paymentBadgeText}</span></div>
            </div>
          </div>
          <div style="font-size: 12px; color: var(--text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${itemsSummary}
          </div>
          <div class="entry-mobile-bottom">
            <span class="tag-pill">${(o.items || []).length} items</span>
            <div class="entry-actions-wrap">
              <button type="button" class="btn btn-secondary btn-sm btn-view-entry" data-id="${o.id}">👁️ View</button>
              ${isOrderVoided ? `
                <button type="button" class="btn btn-ghost btn-sm btn-restore-entry" data-id="${o.id}" style="color: var(--color-success); font-weight: 600;">↩️ Restore</button>
              ` : `
                <button type="button" class="btn btn-ghost btn-sm btn-edit-entry" data-id="${o.id}">✏️ Edit</button>
                <button type="button" class="btn btn-ghost btn-sm btn-void-entry" data-id="${o.id}" style="color: var(--color-danger);">🗑️ Void</button>
              `}
            </div>
          </div>
        </div>
      `;
    });

    if (mobileWrap) mobileWrap.innerHTML = mobileHtml;

    // 3. Attach Row Action Listeners
    this.attachRowEvents();

    // 4. Update Pagination Bar
    if (paginationBar) {
      if (orders.length > visibleCount) {
        paginationBar.style.display = "flex";
        const showingCountEl = document.getElementById("paginatedShowingCount");
        const totalCountEl = document.getElementById("paginatedTotalCount");
        if (showingCountEl) showingCountEl.textContent = visibleCount;
        if (totalCountEl) totalCountEl.textContent = orders.length;
      } else {
        paginationBar.style.display = "none";
      }
    }
  },

  formatPaymentBadge(mode) {
    const map = {
      cash: "💵 Cash",
      upi: "📱 UPI",
      card: "💳 Card",
      split: "⚖️ Split"
    };
    return map[mode] || (mode ? mode.toUpperCase() : "CASH");
  },

  attachRowEvents() {
    // View Details triggers
    document.querySelectorAll(".btn-view-entry").forEach(btn => {
      btn.addEventListener("click", () => {
        const orderId = btn.dataset.id;
        this.openOrderDetails(orderId);
      });
    });

    // Edit Order triggers (Password Protected)
    document.querySelectorAll(".btn-edit-entry").forEach(btn => {
      btn.addEventListener("click", () => {
        const orderId = btn.dataset.id;
        const order = (State.ordersHistory || []).find(o => String(o.id) === String(orderId));
        const orderNum = order ? (order.order_number || `#${order.id}`) : "this transaction";
        this.promptPasswordAuth(() => this.openEditOrderModal(orderId), {
          title: "Authorize Order Modification",
          description: `Editing transaction ${orderNum} requires the administrative passcode.`,
          submitText: "Authorize Edit"
        });
      });
    });

    // Void Order triggers (Password Protected)
    document.querySelectorAll(".btn-void-entry").forEach(btn => {
      btn.addEventListener("click", () => {
        const orderId = btn.dataset.id;
        const order = (State.ordersHistory || []).find(o => String(o.id) === String(orderId));
        const orderNum = order ? (order.order_number || `#${order.id}`) : "this order";
        this.promptPasswordAuth(() => this.openVoidOrderModal(orderId), {
          title: "Authorize Order Void",
          description: `Voiding order ${orderNum} requires the administrative passcode.`,
          submitText: "Authorize Void"
        });
      });
    });

    // Restore Order triggers (Password Protected)
    document.querySelectorAll(".btn-restore-entry").forEach(btn => {
      btn.addEventListener("click", () => {
        const orderId = btn.dataset.id;
        this.confirmRestoreOrder(orderId);
      });
    });
  },

  openOrderDetails(orderId) {
    const order = State.ordersHistory.find(o => String(o.id) === String(orderId)) ||
                  State.voidedOrders.find(o => String(o.id) === String(orderId));
    if (!order) return;

    this.activeSelectedOrderId = orderId;
    const isOrderVoided = !!(order.is_voided || order.status === "voided");

    const dateObj = new Date(order.created_at || Date.now());
    const dateFormatted = dateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    const timeFormatted = dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

    const typePill = document.getElementById("detailOrderTypePill");
    if (typePill) {
      typePill.textContent = (order.order_type || "dine-in").toUpperCase() + (isOrderVoided ? " (VOIDED)" : "");
      typePill.classList.toggle("tag-pill-voided", isOrderVoided);
    }
    document.getElementById("detailOrderNumberBadge").textContent = order.order_number;
    document.getElementById("detailOrderSubtitle").textContent = `Recorded on ${dateFormatted}, ${timeFormatted}`;

    document.getElementById("detailCustomerPhone").textContent = order.customer_phone || "Guest";
    document.getElementById("detailTableName").textContent = order.table_name || "Floor Counter";
    document.getElementById("detailPaymentMode").textContent = this.formatPaymentBadge(order.payment_mode);
    document.getElementById("detailGrandTotal").textContent = `₹${(order.grand_total || 0).toFixed(2)}`;

    // Void Banner section
    const voidBanner = document.getElementById("detailVoidBanner");
    const btnVoid = document.getElementById("btnVoidFromDetails");
    const btnRestore = document.getElementById("btnRestoreFromDetails");

    if (voidBanner) {
      if (isOrderVoided) {
        voidBanner.style.display = "block";
        const vDateObj = order.voided_at ? new Date(order.voided_at) : dateObj;
        const vDateStr = vDateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
        const vTimeStr = vDateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
        const tsEl = document.getElementById("detailVoidTimestamp");
        if (tsEl) tsEl.textContent = `${vDateStr}, ${vTimeStr}`;
        const reasonEl = document.getElementById("detailVoidReason");
        if (reasonEl) reasonEl.textContent = order.void_reason || "Billing Entry Error";
        const notesRow = document.getElementById("detailVoidNotesRow");
        const notesEl = document.getElementById("detailVoidNotes");
        if (order.void_notes) {
          if (notesRow) notesRow.style.display = "block";
          if (notesEl) notesEl.textContent = `"${order.void_notes}"`;
        } else {
          if (notesRow) notesRow.style.display = "none";
        }
        const byEl = document.getElementById("detailVoidedBy");
        if (byEl) byEl.textContent = order.voided_by || "Admin / Manager";

        if (btnVoid) btnVoid.style.display = "none";
        if (btnRestore) btnRestore.style.display = "inline-flex";
      } else {
        voidBanner.style.display = "none";
        if (btnVoid) btnVoid.style.display = "inline-flex";
        if (btnRestore) btnRestore.style.display = "none";
      }
    }

    // Items table
    let itemsHtml = "";
    (order.items || []).forEach(it => {
      const totalQty = it.qty || 1;
      const giftQty = (it.giftQty !== undefined) ? it.giftQty : (it.isGift ? totalQty : 0);
      const chargeableQty = Math.max(0, totalQty - giftQty);
      const lineAmt = (it.unitPrice * chargeableQty).toFixed(2);
      const addonsStr = (it.addons || []).map(a => a.name).join(", ");
      let giftBadge = "";
      if (giftQty > 0) {
        if (giftQty >= totalQty) {
          giftBadge = '<span class="gift-badge">GIFT</span>';
        } else {
          giftBadge = `<span class="gift-badge gift-partial-badge">${giftQty} GIFT</span>`;
        }
      }
      itemsHtml += `
        <tr>
          <td>
            <div style="display: flex; flex-direction: column;">
              <span style="font-weight: 600;">${it.name} ${giftBadge}</span>
              ${it.variantName || addonsStr ? `<span style="font-size: 11px; color: var(--text-dim);">${it.variantName ? it.variantName : ''}${addonsStr ? ' • ' + addonsStr : ''}</span>` : ''}
            </div>
          </td>
          <td>${it.qty || 1}</td>
          <td>₹${(it.unitPrice || 0).toFixed(2)}</td>
          <td style="text-align: right; font-weight: 700;">₹${lineAmt}</td>
        </tr>
      `;
    });
    document.getElementById("detailItemsTableBody").innerHTML = itemsHtml;

    // Financial breakdown
    document.getElementById("detailSubtotal").textContent = `₹${(order.subtotal || 0).toFixed(2)}`;
    document.getElementById("detailDiscount").textContent = `- ₹${(order.discount || 0).toFixed(2)}`;
    document.getElementById("detailTax").textContent = `+ ₹${(order.tax || 0).toFixed(2)}`;
    document.getElementById("detailFinalTotal").textContent = `₹${(order.grand_total || 0).toFixed(2)}`;

    // Notes
    const parsedNotes = (typeof CheckoutWizardController !== "undefined" && CheckoutWizardController.parseOrderNotes) 
      ? CheckoutWizardController.parseOrderNotes(order.notes) 
      : { customerNote: order.notes || "", operatorNote: "" };

    const notesBox = document.getElementById("detailNotesBox");
    const notesText = document.getElementById("detailNotesText");
    if (parsedNotes.customerNote) {
      notesBox.style.display = "block";
      notesText.textContent = `"${parsedNotes.customerNote}"`;
    } else {
      notesBox.style.display = "none";
    }

    // Operator Private Remark
    const opNotesBox = document.getElementById("detailOperatorNoteBox");
    const opNotesText = document.getElementById("detailOperatorNoteText");
    if (opNotesBox && opNotesText) {
      if (parsedNotes.operatorNote) {
        opNotesBox.style.display = "block";
        opNotesText.textContent = parsedNotes.operatorNote;
      } else {
        opNotesBox.style.display = "none";
      }
    }

    UIController.openModal("modalEntryDetails");
  },

  promptPasswordAuth(actionCallback, options = {}) {
    this.pendingAuthAction = actionCallback;

    const titleEl = document.getElementById("entryAuthTitle");
    if (titleEl) {
      titleEl.textContent = options.title || "Admin Authorization";
    }

    const descEl = document.getElementById("entryAuthDescription");
    if (descEl) {
      descEl.textContent = options.description || "Modifying, voiding, or restoring transactions requires the administrative passcode.";
    }

    const submitBtn = document.getElementById("btnSubmitEntryAuth");
    if (submitBtn) {
      submitBtn.textContent = options.submitText || "Authorize Action";
    }

    const pwdInput = document.getElementById("entryAuthPassword");
    const errBadge = document.getElementById("entryAuthErrorBadge");
    if (pwdInput) {
      pwdInput.value = "";
      setTimeout(() => pwdInput.focus(), 80);
    }
    if (errBadge) errBadge.style.display = "none";
    UIController.openModal("modalEntryAuth");
  },

  openEditOrderModal(orderId) {
    const order = State.ordersHistory.find(o => String(o.id) === String(orderId));
    if (!order) {
      if (State.voidedOrders.some(o => String(o.id) === String(orderId))) {
        alert("This order is currently voided. Please restore it before editing.");
      }
      return;
    }

    this.activeSelectedOrderId = orderId;

    document.getElementById("editOrderId").value = order.id;
    document.getElementById("editOrderTitle").textContent = `Edit Transaction ${order.order_number}`;
    document.getElementById("editCustomerPhone").value = order.customer_phone || "";
    document.getElementById("editPaymentMode").value = order.payment_mode || "cash";
    document.getElementById("editDiscountInput").value = order.discount || 0;
    document.getElementById("editTaxRateInput").value = order.tax_rate !== undefined ? order.tax_rate : 0; // default rate 0%
    const defaultFooter = (State.settings && State.settings.receipt_footer) ? State.settings.receipt_footer : "Thank You, Visit Again!";
    const parsedNotes = (typeof CheckoutWizardController !== "undefined" && CheckoutWizardController.parseOrderNotes) 
      ? CheckoutWizardController.parseOrderNotes(order.notes) 
      : { customerNote: order.notes || "", operatorNote: "" };

    const editNotesEl = document.getElementById("editOrderNotes");
    if (editNotesEl) {
      editNotesEl.value = parsedNotes.customerNote || defaultFooter;
      editNotesEl.placeholder = defaultFooter;
    }
    const editOpNoteEl = document.getElementById("editOperatorNote");
    if (editOpNoteEl) {
      editOpNoteEl.value = parsedNotes.operatorNote || "";
    }
    document.getElementById("editOrderRecalculatedTotal").textContent = `₹${(order.grand_total || 0).toFixed(2)}`;

    UIController.openModal("modalEditOrder");
  },

  saveEditedOrder() {
    const orderId = document.getElementById("editOrderId").value;
    const order = State.ordersHistory.find(o => String(o.id) === String(orderId));
    if (!order) return;

    let newPhone = document.getElementById("editCustomerPhone").value.trim();
    if (newPhone.toLowerCase() === "guest" || newPhone === "") {
      newPhone = "Guest";
    } else {
      const digitsOnly = newPhone.replace(/\D/g, "");
      if (digitsOnly.length !== 10) {
        alert(`Customer mobile must be exactly 10 digits (currently ${digitsOnly.length}/10), or 'Guest'.`);
        document.getElementById("editCustomerPhone").focus();
        return;
      }
      newPhone = digitsOnly;
    }
    const newPayment = document.getElementById("editPaymentMode").value;
    const defaultFooter = (State.settings && State.settings.receipt_footer) ? State.settings.receipt_footer : "Thank You, Visit Again!";
    const editNotesEl = document.getElementById("editOrderNotes");
    const newCustNotes = (editNotesEl && editNotesEl.value.trim()) ? editNotesEl.value.trim() : defaultFooter;
    const editOpNoteEl = document.getElementById("editOperatorNote");
    const newOpNotes = (editOpNoteEl && editOpNoteEl.value.trim()) ? editOpNoteEl.value.trim() : "";
    const newNotes = (typeof CheckoutWizardController !== "undefined" && CheckoutWizardController.serializeOrderNotes)
      ? CheckoutWizardController.serializeOrderNotes(newCustNotes, newOpNotes)
      : newCustNotes;
    const newDiscount = parseFloat(document.getElementById("editDiscountInput").value) || 0;
    const newTaxRate = parseFloat(document.getElementById("editTaxRateInput").value) || 0;

    const sub = order.subtotal || 0;
    const netAfterDisc = Math.max(0, sub - newDiscount);
    const taxVal = (netAfterDisc * newTaxRate) / 100;
    const grand = netAfterDisc + taxVal;

    order.customer_phone = newPhone || "Guest";
    order.payment_mode = newPayment;
    order.notes = newNotes;
    order.discount = newDiscount;
    order.tax = taxVal;
    order.grand_total = grand;

    // Persist changes
    StorageController.pushOrderArchive(order);

    UIController.closeModal("modalEditOrder");
    this.renderEntriesView();
  },

  openVoidOrderModal(orderId) {
    const order = State.ordersHistory.find(o => String(o.id) === String(orderId)) ||
                  State.voidedOrders.find(o => String(o.id) === String(orderId));
    if (!order) return;

    this.activeSelectedOrderId = orderId;
    const voidIdInput = document.getElementById("voidOrderId");
    if (voidIdInput) voidIdInput.value = order.id;
    const orderLabel = document.getElementById("voidOrderNumberLabel");
    if (orderLabel) orderLabel.textContent = order.order_number || `#${order.id}`;

    const amountLabel = document.getElementById("voidOrderAmountLabel");
    if (amountLabel) amountLabel.textContent = `₹${(order.grand_total || 0).toFixed(2)}`;

    const tableLabel = document.getElementById("voidOrderTableLabel");
    if (tableLabel) tableLabel.textContent = `Table: ${order.table_name || 'Counter'} • Customer: ${order.customer_phone || 'Guest'}`;

    const reasonSelect = document.getElementById("voidReasonSelect");
    if (reasonSelect) reasonSelect.value = "Billing Entry Error";

    const notesInput = document.getElementById("voidNotesInput");
    if (notesInput) notesInput.value = "";

    UIController.openModal("modalVoidOrder");
  },

  async confirmVoidOrder() {
    const voidIdInput = document.getElementById("voidOrderId");
    const orderId = (voidIdInput && voidIdInput.value) ? voidIdInput.value : this.activeSelectedOrderId;
    if (!orderId) return;

    const reasonSelect = document.getElementById("voidReasonSelect");
    const notesInput = document.getElementById("voidNotesInput");
    const reason = (reasonSelect && reasonSelect.value) ? reasonSelect.value : "Billing Entry Error";
    const notes = (notesInput && notesInput.value.trim()) ? notesInput.value.trim() : "";

    const confirmBtn = document.getElementById("btnConfirmVoid");
    const originalText = confirmBtn ? confirmBtn.textContent : "Confirm Void Order";
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = "Voiding...";
    }

    try {
      await StorageController.voidOrderArchive(orderId, {
        reason,
        notes,
        voidedAt: new Date().toISOString(),
        voidedBy: "Admin / Manager"
      });
      this.activeSelectedOrderId = null;
      if (voidIdInput) voidIdInput.value = "";
      if (notesInput) notesInput.value = "";
      UIController.closeModal("modalVoidOrder");
      UIController.closeModal("modalEntryDetails");
      if (typeof UIController !== "undefined" && UIController.showToast) {
        UIController.showToast("Order soft-deleted & moved to Voided audit log", "warning");
      }
    } catch (err) {
      console.error("Error voiding order:", err);
      alert("Failed to void order: " + (err.message || err));
    } finally {
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = originalText;
      }
    }
  },

  confirmRestoreOrder(orderId) {
    if (!orderId) return;
    const order = (State.voidedOrders || []).find(o => String(o.id) === String(orderId)) ||
                  (State.ordersHistory || []).find(o => String(o.id) === String(orderId));
    const orderNum = order ? (order.order_number || `#${order.id}`) : "this order";

    this.promptPasswordAuth(async () => {
      try {
        await StorageController.restoreVoidedOrder(orderId);
        UIController.closeModal("modalEntryDetails");
        if (typeof UIController !== "undefined" && UIController.showToast) {
          UIController.showToast(`Order ${orderNum} restored to active sales`, "success");
        }
      } catch (err) {
        console.error("Error restoring order:", err);
        if (typeof alert !== "undefined") {
          alert("Failed to restore order: " + (err.message || err));
        }
      }
    }, {
      title: "Authorize Order Restoration",
      description: `Restoring voided order ${orderNum} back into active sales requires the administrative passcode.`,
      submitText: "Authorize & Restore"
    });
  }
};
if (typeof window !== "undefined") {
  window.EntriesController = EntriesController;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = EntriesController;
}
