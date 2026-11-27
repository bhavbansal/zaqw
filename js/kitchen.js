// --------------------------------------------------------------------------
// 6C. KITCHEN DISPLAY SYSTEM CONTROLLER (Granular Line-Item Lifecycle)
// --------------------------------------------------------------------------
const KitchenController = {
  undoTimer: null,
  undoSecondsLeft: 5,
  longPressTimer: null,
  activePressTarget: null,
  longPressTriggered: false,
  _longPressBound: false,

  init() {
    KitchenAudioEngine.init();

    // 1. Sound Toggle Button
    const btnSound = document.getElementById("btnToggleKitchenSound");
    if (btnSound) {
      btnSound.addEventListener("click", () => {
        State.kdsSoundEnabled = !State.kdsSoundEnabled;
        this.updateSoundButtonUI();
        if (State.kdsSoundEnabled) {
          KitchenAudioEngine.playChime();
        }
      });
      this.updateSoundButtonUI();
    }

    // 2. Test Chime Button
    const btnTestChime = document.getElementById("btnTestKitchenChime");
    if (btnTestChime) {
      btnTestChime.addEventListener("click", () => {
        KitchenAudioEngine.playChime();
      });
    }

    // 3. Active Prep Only Toggle
    const togglePrep = document.getElementById("toggleActivePrepOnly");
    if (togglePrep) {
      togglePrep.checked = State.kdsActivePrepOnly;
      togglePrep.addEventListener("change", (e) => {
        State.kdsActivePrepOnly = e.target.checked;
        this.renderKds();
      });
    }

    // 4. Undo Toast Button
    const btnUndo = document.getElementById("btnKitchenUndo");
    if (btnUndo) {
      btnUndo.addEventListener("click", () => this.executeUndo());
    }

    // 5. Start live second-by-second heartbeat for elapsed timers & urgency
    this.startHeartbeat();

    // 6. Bind 600ms Long-Press Reversal Handler on KDS Action Chips
    this.initLongPressHandler();

    // Initial render
    this.renderKds();
  },

  initLongPressHandler() {
    const grid = document.getElementById("kitchenCardsGrid");
    if (!grid || this._longPressBound) return;
    this._longPressBound = true;

    // Pointerdown starts 600ms long-press hold timer
    grid.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest(".btn-action-chip[data-revert-from], .chip-ghost-all[data-revert-from], .kds-chip[data-revert-from], .kds-chip-batch[data-revert-from]");
      if (!btn) return;

      this.longPressTriggered = false;
      this.activePressTarget = btn;
      btn.classList.add("is-holding");

      // Mount thumb-safe floating progress pill above the button
      if (this.activePillOverlay) {
        this.activePillOverlay.remove();
        this.activePillOverlay = null;
      }
      const rect = btn.getBoundingClientRect();
      const pill = document.createElement("div");
      pill.className = "kds-revert-pill-overlay";
      pill.innerHTML = `
        <span class="pill-spin-icon">↺</span>
        <span class="pill-text">Hold to Revert</span>
        <div class="pill-track"><div class="pill-fill"></div></div>
      `;
      pill.style.left = `${rect.left + rect.width / 2}px`;
      pill.style.top = `${Math.max(10, rect.top - 38)}px`;
      document.body.appendChild(pill);
      this.activePillOverlay = pill;

      if (this.longPressTimer) clearTimeout(this.longPressTimer);
      this.longPressTimer = setTimeout(() => {
        this.longPressTriggered = true;
        if (this.activePillOverlay) {
          this.activePillOverlay.remove();
          this.activePillOverlay = null;
        }

        btn.classList.remove("is-holding");
        btn.classList.add("reverted-snap");

        if (navigator.vibrate) {
          try { navigator.vibrate([40, 30, 40]); } catch (_) {}
        }

        const ticketId = btn.dataset.ticketId;
        const itemIdx = parseInt(btn.dataset.itemIdx, 10);
        const revertFrom = btn.dataset.revertFrom;
        const count = parseInt(btn.dataset.revertCount || "1", 10);

        this._lastRevertedKey = `${ticketId}_${itemIdx}`;

        // 160ms delay allows the rewind snap animation and haptics to register before DOM refresh
        setTimeout(() => {
          this.revertUnit(ticketId, itemIdx, revertFrom, count);
        }, 160);
      }, 600);
    });

    const clearPress = () => {
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      if (this.activePillOverlay) {
        this.activePillOverlay.remove();
        this.activePillOverlay = null;
      }
      if (this.activePressTarget) {
        this.activePressTarget.classList.remove("is-holding");
        this.activePressTarget = null;
      }
    };

    grid.addEventListener("pointerup", clearPress);
    grid.addEventListener("pointercancel", clearPress);
    grid.addEventListener("pointerleave", clearPress);

    // Intercept click: suppress forward advance if long-press triggered reversal!
    grid.addEventListener("click", (e) => {
      const btn = e.target.closest(".btn-action-chip, .chip-ghost-all, .kds-chip, .kds-chip-batch");
      if (btn && this.longPressTriggered) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.longPressTriggered = false;
      }
    }, true);
  },

  updateSoundButtonUI() {
    const iconEl = document.getElementById("kdsSoundIcon");
    const labelEl = document.getElementById("kdsSoundLabel");
    if (iconEl && labelEl) {
      iconEl.textContent = State.kdsSoundEnabled ? "🔔" : "🔕";
      labelEl.textContent = State.kdsSoundEnabled ? "Sound On" : "Muted";
    }
  },

  startHeartbeat() {
    if (State.kdsTimerInterval) clearInterval(State.kdsTimerInterval);
    State.kdsTimerInterval = setInterval(() => {
      this.updateTimerDisplay();
    }, 1000);
  },

  formatElapsedTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hrs}h ${remMins.toString().padStart(2, "0")}m`;
    }
    return `${mins}m ${secs.toString().padStart(2, "0")}s`;
  },

  updateTimerDisplay() {
    let urgentCount = 0;
    const now = Date.now();

    document.querySelectorAll(".kds-card").forEach(card => {
      const ticketId = card.dataset.ticketId;
      const ticket = State.kitchenTickets.find(t => t.id === ticketId);
      if (!ticket) return;

      const timerBadge = card.querySelector(".kds-timer-badge, .kds-timer-editorial");
      if (!timerBadge) return;

      const counts = this.getTicketActiveUnitsCount(ticket);
      const isCancelledOrEmpty = ticket.status === "cancelled" || ticket.status === "served" || counts.totalActive === 0;

      if (isCancelledOrEmpty) {
        timerBadge.classList.remove("timer-normal", "timer-warning", "timer-urgent");
        card.classList.remove("status-urgent");
        if (ticket.status === "cancelled" || (Array.isArray(ticket.cancellations) && ticket.cancellations.length > 0)) {
          timerBadge.className = "kds-timer-editorial timer-cancelled";
          timerBadge.textContent = "🛑 Cancelled";
        } else if (ticket.status === "served" || counts.totalActive === 0) {
          timerBadge.className = "kds-timer-editorial timer-served";
          timerBadge.textContent = "✓ Served";
        }
        return;
      }

      const createdTime = new Date(ticket.created_at).getTime();
      const elapsedSec = (now - createdTime) / 1000;
      timerBadge.textContent = `⏱️ ${this.formatElapsedTime(elapsedSec)}`;

      // Urgency color coding: <10m (normal green), 10-20m (warning amber), >20m (urgent red)
      timerBadge.classList.remove("timer-normal", "timer-warning", "timer-urgent");
      card.classList.remove("status-urgent");

      if (elapsedSec >= 1200) {
        timerBadge.classList.add("timer-urgent");
        card.classList.add("status-urgent");
        urgentCount++;
      } else if (elapsedSec >= 600) {
        timerBadge.classList.add("timer-warning");
      } else {
        timerBadge.classList.add("timer-normal");
      }
    });

    const urgentBadge = document.getElementById("kdsCountUrgent");
    if (urgentBadge) urgentBadge.textContent = urgentCount.toString();
  },

  getTicketActiveUnitsCount(ticket) {
    let pending = 0, preparing = 0, ready = 0, served = 0;
    (ticket.items || []).forEach(it => {
      const u = it.units || { pending: it.qty || 1, preparing: 0, ready: 0, served: 0 };
      pending += (u.pending || 0);
      preparing += (u.preparing || 0);
      ready += (u.ready || 0);
      served += (u.served || 0);
    });
    return { pending, preparing, ready, served, totalActive: pending + preparing + ready };
  },

  recalculateTicketOverallStatus(ticket) {
    const { pending, preparing, ready, served, totalActive } = this.getTicketActiveUnitsCount(ticket);
    const hasCancellations = Array.isArray(ticket.cancellations) && ticket.cancellations.length > 0;
    if (totalActive === 0) {
      if (hasCancellations) {
        ticket.status = "cancelled";
      } else {
        ticket.status = "served";
      }
    } else if (pending === 0 && preparing === 0 && ready > 0) {
      ticket.status = "all_ready";
    } else if (preparing > 0) {
      ticket.status = "cooking";
    } else {
      ticket.status = "queued";
    }
    ticket.updated_at = new Date().toISOString();
  },

  renderKitchenGrid() {
    this.renderKds();
  },

  renderKds() {
    const grid = document.getElementById("kitchenCardsGrid");
    const emptyState = document.getElementById("kitchenEmptyState");
    if (!grid) return;

    let totalActiveTickets = 0;
    let totalCookingTickets = 0;
    let totalReadyTickets = 0;
    let totalUrgentTickets = 0;
    const now = Date.now();

    // Filter tickets: respect Active Prep Only toggle
    const candidateTickets = State.kitchenTickets.filter(ticket => {
      const counts = this.getTicketActiveUnitsCount(ticket);
      const hasCancellations = Array.isArray(ticket.cancellations) && ticket.cancellations.length > 0;
      const isServed = ticket.status === "served" || counts.totalActive === 0;
      const isCancelled = ticket.status === "cancelled";

      // When "Active Prep Only" is ON (default), only show tickets with active items or pending cancellations
      if (State.kdsActivePrepOnly) {
        if (isServed && !hasCancellations) return false;
        if (isCancelled && !hasCancellations) return false;
        return true;
      }

      // When "Active Prep Only" is OFF, show active tickets AND recently served/completed tickets
      // (Keep pure cancelled tickets hidden unless they have alert notifications)
      if (isCancelled && !hasCancellations) return false;
      return true;
    });

    // Enforce table-level singleton on KDS: exactly one active card per physical table
    // Sort candidate tickets so active tickets always take precedence over old served ones for the same table
    candidateTickets.sort((a, b) => {
      const aActive = this.getTicketActiveUnitsCount(a).totalActive > 0;
      const bActive = this.getTicketActiveUnitsCount(b).totalActive > 0;
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const seenTables = new Set();
    const visibleTickets = [];
    candidateTickets.forEach(ticket => {
      const key = ticket.table_id || ticket.id;
      if (!seenTables.has(key)) {
        seenTables.add(key);
        visibleTickets.push(ticket);
      }
    });

    // FIFO Priority Sorting (Bug C Fix):
    // Standard Commercial Kitchen Order: Oldest active ticket first (at top-left) so delayed orders get expedited!
    // Completed/served tickets placed at the end, sorted by completion/update time.
    visibleTickets.sort((a, b) => {
      const aActive = this.getTicketActiveUnitsCount(a).totalActive > 0;
      const bActive = this.getTicketActiveUnitsCount(b).totalActive > 0;
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;
      if (aActive && bActive) {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime(); // FIFO: Oldest order first
      }
      return new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime();
    });

    // Calculate metrics strictly from visible tickets
    visibleTickets.forEach(ticket => {
      const counts = this.getTicketActiveUnitsCount(ticket);
      if (counts.totalActive > 0) {
        totalActiveTickets++;
        if (counts.preparing > 0) totalCookingTickets++;
        if (counts.ready > 0) totalReadyTickets++;
        const elapsedSec = (now - new Date(ticket.created_at).getTime()) / 1000;
        if (elapsedSec >= 1200) totalUrgentTickets++;
      }
    });

    // Update metric pills
    const elActive = document.getElementById("kdsCountActive");
    const elCooking = document.getElementById("kdsCountCooking");
    const elReady = document.getElementById("kdsCountReady");
    const elUrgent = document.getElementById("kdsCountUrgent");
    if (elActive) elActive.textContent = totalActiveTickets.toString();
    if (elCooking) elCooking.textContent = totalCookingTickets.toString();
    if (elReady) elReady.textContent = totalReadyTickets.toString();
    if (elUrgent) elUrgent.textContent = totalUrgentTickets.toString();

    if (visibleTickets.length === 0) {
      grid.innerHTML = "";
      if (emptyState) emptyState.style.display = "block";
      return;
    }

    if (emptyState) emptyState.style.display = "none";

    let html = "";
    visibleTickets.forEach(ticket => {
      const counts = this.getTicketActiveUnitsCount(ticket);
      const createdTime = new Date(ticket.created_at).getTime();
      const elapsedSec = (now - createdTime) / 1000;
      const timeStr = this.formatElapsedTime(elapsedSec);
      const orderTimeStr = ticket.created_at ? new Date(ticket.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : "";

      const isServed = ticket.status === "served" || counts.totalActive === 0;

      let timerClass = "timer-normal";
      let cardStatusClass = "";
      if (!isServed) {
        if (elapsedSec >= 1200) {
          timerClass = "timer-urgent";
          cardStatusClass = "status-urgent";
        } else if (elapsedSec >= 600) {
          timerClass = "timer-warning";
        }
      } else {
        cardStatusClass = "status-served-card";
      }

      if (counts.preparing > 0 && !cardStatusClass) {
        cardStatusClass = "status-cooking";
      } else if (counts.ready > 0 && counts.pending === 0 && counts.preparing === 0 && !cardStatusClass) {
        cardStatusClass = "status-ready";
      }

      const orderType = (ticket.order_type || "dine-in").toLowerCase();
      let orderTypeBadge = `<span class="zinc-tag-badge">🍽️ Dine-In</span>`;
      if (orderType === "takeaway") {
        orderTypeBadge = `<span class="zinc-tag-badge">🛍️ Takeaway</span>`;
      } else if (orderType === "delivery") {
        orderTypeBadge = `<span class="zinc-tag-badge">🚚 Delivery</span>`;
      }

      // Check if all active items on this card are prepped
      const allPrepped = counts.pending === 0 && counts.preparing === 0 && (counts.ready > 0 || counts.served > 0);

      // Render Line-Item rows (Clean editorial rows separated by hairline Cloud borders - No nested grey boxes!)
      let itemsHtml = "";
      (ticket.items || []).forEach((item, itemIdx) => {
        const units = item.units || { pending: item.qty || 1, preparing: 0, ready: 0, served: 0 };
        const totalItemQty = item.qty || ((units.pending || 0) + (units.preparing || 0) + (units.ready || 0) + (units.served || 0)) || 1;
        const totalActiveUnits = (units.pending || 0) + (units.preparing || 0) + (units.ready || 0);

        // If no active units and active prep only is on, skip if already served
        if (totalActiveUnits === 0 && State.kdsActivePrepOnly) {
          return;
        }

        const addonsList = Array.isArray(item.addons) ? item.addons : [];
        const addonsPills = addonsList.map(a => `<span class="kds-addon-chip">+ ${a.name}</span>`).join("");
        const variantText = item.variantName ? `<span class="kds-item-subtext">↳ ${item.variantName}</span>` : "";

        // Status highlight class for this item row
        let itemStatusClass = "status-pending";
        if (totalActiveUnits === 0 && units.served > 0) {
          itemStatusClass = "status-served";
        } else if (units.preparing > 0) {
          itemStatusClass = "status-preparing";
        } else if (units.ready > 0 && units.pending === 0) {
          itemStatusClass = "status-ready";
        }

        // Build action chips adhering strictly to 14px button geometry (DESIGN.md)
        let chipsHtml = "";
        if (totalActiveUnits > 0) {
          // If all active units are in the same stage, show a single clean button
          if (units.pending > 0 && units.preparing === 0 && units.ready === 0) {
            chipsHtml = `
              <button type="button" class="btn-action-chip chip-outline" title="Start cooking" onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'pending', 'preparing', 1)">
                ${units.pending > 1 ? `<span class="chip-count">${units.pending}×</span>` : ""}Start
              </button>
              ${units.pending > 1 ? `
                <button type="button" class="chip-ghost-all" title="Start all ${units.pending}" onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'pending', 'preparing', ${units.pending})">
                  All
                </button>
              ` : ""}
            `;
          } else if (units.preparing > 0 && units.pending === 0 && units.ready === 0) {
            chipsHtml = `
              <button type="button" class="btn-action-chip chip-ember" title="Tap: Ready · Hold (0.6s): Revert 1 to Cooking"
                data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="preparing" data-revert-count="1"
                onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'preparing', 'ready', 1)">
                ${units.preparing > 1 ? `<span class="chip-count">${units.preparing}×</span>` : ""}Ready
              </button>
              ${units.preparing > 1 ? `
                <button type="button" class="chip-ghost-all" title="Tap: Ready all · Hold (0.6s): Revert all to Pending"
                  data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="preparing" data-revert-count="${units.preparing}"
                  onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'preparing', 'ready', ${units.preparing})">
                  All
                </button>
              ` : ""}
            `;
          } else if (units.ready > 0 && units.pending === 0 && units.preparing === 0) {
            chipsHtml = `
              <button type="button" class="btn-action-chip chip-primary-dark" title="Tap: Serve · Hold (0.6s): Revert 1 to Cooking"
                data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="ready" data-revert-count="1"
                onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'ready', 'served', 1)">
                ${units.ready > 1 ? `<span class="chip-count">${units.ready}×</span>` : ""}Serve
              </button>
              ${units.ready > 1 ? `
                <button type="button" class="chip-ghost-all" title="Tap: Serve all · Hold (0.6s): Revert all to Cooking"
                  data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="ready" data-revert-count="${units.ready}"
                  onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'ready', 'served', ${units.ready})">
                  All
                </button>
              ` : ""}
            `;
          } else {
            // Split status: show compact unified chips side-by-side inside this SAME item
            let splitChips = [];
            if (units.pending > 0) {
              splitChips.push(`
                <button type="button" class="btn-action-chip chip-outline" title="Start 1 unit" onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'pending', 'preparing', 1)">
                  ${units.pending > 1 ? `${units.pending}× ` : ""}Start
                </button>
              `);
            }
            if (units.preparing > 0) {
              splitChips.push(`
                <button type="button" class="btn-action-chip chip-ember" title="Tap: Ready 1 · Hold (0.6s): Revert to Pending"
                  data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="preparing" data-revert-count="1"
                  onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'preparing', 'ready', 1)">
                  ${units.preparing > 1 ? `${units.preparing}× ` : ""}Ready
                </button>
              `);
            }
            if (units.ready > 0) {
              splitChips.push(`
                <button type="button" class="btn-action-chip chip-primary-dark" title="Tap: Serve 1 · Hold (0.6s): Revert to Cooking"
                  data-ticket-id="${ticket.id}" data-item-idx="${itemIdx}" data-revert-from="ready" data-revert-count="1"
                  onclick="KitchenController.advanceUnit('${ticket.id}', ${itemIdx}, 'ready', 'served', 1)">
                  ${units.ready > 1 ? `${units.ready}× ` : ""}Serve
                </button>
              `);
            }
            chipsHtml = splitChips.join("");
          }

          // If some units are already served, show subtle done indicator
          if (units.served > 0) {
            chipsHtml += `<span class="kds-chip-served-tag" title="${units.served} already served">✓${units.served}</span>`;
          }
        } else if (units.served > 0) {
          chipsHtml = `<span class="kds-chip-served-tag">✓ All served</span>`;
        }

        const activeStagesCount = (units.pending > 0 ? 1 : 0) + (units.preparing > 0 ? 1 : 0) + (units.ready > 0 ? 1 : 0);
        const isSplit = activeStagesCount > 1;
        const isJustReverted = this._lastRevertedKey === `${ticket.id}_${itemIdx}`;

        // Compute Gift Badge HTML: handles full gift vs partial gift (e.g. 1 of 3 Free)
        let giftBadgeHtml = "";
        const itemGiftQty = (item.giftQty !== undefined) ? item.giftQty : (item.isGift ? totalItemQty : 0);
        if (itemGiftQty > 0) {
          if (itemGiftQty >= totalItemQty) {
            giftBadgeHtml = `<span class="kds-gift-badge" title="All ${totalItemQty} units complimentary">🎁 Gift</span>`;
          } else {
            giftBadgeHtml = `<span class="kds-gift-badge kds-gift-partial" title="${itemGiftQty} of ${totalItemQty} units complimentary">🎁 ${itemGiftQty} of ${totalItemQty} Gift</span>`;
          }
        }

        itemsHtml += `
          <div class="kds-editorial-item-row ${itemStatusClass} ${isSplit ? 'kds-item-split' : ''} ${isJustReverted ? 'item-just-reverted' : ''}">
            <div class="kds-item-main">
              <span class="kds-item-qty-tag">${totalItemQty}×</span>
              <div class="kds-item-content">
                <div class="kds-item-title-line">
                  <span class="kds-item-name-text">${item.name}</span>
                  ${giftBadgeHtml}
                </div>
                ${variantText}
                ${addonsPills ? `<div class="kds-addons-wrap">${addonsPills}</div>` : ""}
              </div>
            </div>
            <div class="kds-editorial-actions">
              ${chipsHtml}
            </div>
          </div>
        `;
      });

      // Cancellation alerts if customer cancelled item while in-prep
      let cancelAlertsHtml = "";
      if (Array.isArray(ticket.cancellations) && ticket.cancellations.length > 0) {
        cancelAlertsHtml = ticket.cancellations.map((c, cIdx) => `
          <div class="kds-editorial-item-row status-cancelled" style="border-left: 3px solid #ef4444; padding-left: 8px;">
            <div class="kds-item-main">
              <span class="kds-item-qty-tag" style="color: #ef4444; border-color: rgba(239,68,68,0.3);">*${c.qty || 1}</span>
              <div class="kds-item-content">
                <div class="kds-item-title-line">
                  <span class="kds-item-name-text" style="color: #ef4444; text-decoration: line-through;">${c.name}</span>
                  <span class="kds-cancel-badge">CANCELLED</span>
                </div>
              </div>
            </div>
            <div class="kds-editorial-actions">
              <button type="button" class="btn-action-chip" style="background: #ef4444; color: #fff; border: none; height: 32px;" onclick="KitchenController.dismissCancellation('${ticket.id}', ${cIdx})">Dismiss</button>
            </div>
          </div>
        `).join("");
      }

      // Refined Editorial Chef Notes Callout (No yellow bootstrap alert!)
      let chefNotesHtml = "";
      if (ticket.chef_notes && ticket.chef_notes.trim()) {
        chefNotesHtml = `
          <div class="kds-chef-callout">
            <span style="font-size: 14px; flex-shrink: 0;">👨‍🍳</span>
            <div><strong>Chef Note:</strong> ${ticket.chef_notes.trim()}</div>
          </div>
        `;
      }

      html += `
        <div class="kds-card ${cardStatusClass}" data-ticket-id="${ticket.id}">
          <div class="kds-card-header">
            <div class="kds-header-top-row">
              <div class="kds-table-title">${ticket.table_name || 'Table Order'}</div>
              <div class="kds-header-actions">
                ${orderTypeBadge}
                <button type="button" class="zinc-icon-btn" title="Reprint KOT Slip" onclick="event.stopPropagation(); KitchenController.printKotSlipById('${ticket.id}')">
                  🖨️
                </button>
              </div>
            </div>
            <div class="kds-header-sub-row">
              <span class="kds-ticket-meta">
                #${ticket.ticket_number || ticket.id}${orderTimeStr ? ` · ${orderTimeStr}` : ""}
              </span>
              <div style="display: inline-flex; align-items: center; gap: 6px;">
                ${ticket.status === "cancelled" 
                  ? `<span class="kds-timer-editorial timer-cancelled">🛑 Cancelled</span>` 
                  : (isServed 
                      ? `<span class="kds-timer-editorial timer-served">✓ Served</span>` 
                      : `<span class="kds-timer-editorial ${timerClass}">⏱️ ${timeStr}</span>`)}
                ${allPrepped && !isServed ? `<span class="zinc-tag-badge badge-all-ready">🎉 Ready</span>` : ""}
              </div>
            </div>
          </div>

          ${chefNotesHtml}

          <div class="kds-items-editorial-list">
            ${itemsHtml}
            ${cancelAlertsHtml}
            ${!itemsHtml && !cancelAlertsHtml ? '<p style="font-size: 13px; color: var(--color-fog); text-align: center; margin: 12px 0;">All items served.</p>' : ''}
          </div>

          <div class="kds-footer-editorial">
            <div class="kds-footer-meta-row">
              <span>
                <strong>${counts.totalActive > 0 ? counts.totalActive : (cancelAlertsHtml ? '⚠️' : '✓')}</strong> 
                ${counts.totalActive > 0 ? 'active items' : (cancelAlertsHtml ? 'Item Cancelled' : 'All served')}
              </span>
              ${counts.totalActive > 0 ? `
                <span>
                  ${counts.preparing > 0 ? `<span style="color: var(--color-ember); font-weight: 600;">${counts.preparing} cook</span>` : ""}
                  ${counts.preparing > 0 && counts.ready > 0 ? ` · ` : ""}
                  ${counts.ready > 0 ? `<span style="color: var(--color-obsidian); font-weight: 600;">${counts.ready} ready</span>` : ""}
                  ${counts.pending > 0 ? `${(counts.preparing > 0 || counts.ready > 0) ? ` · ` : ""}${counts.pending} queued` : ""}
                </span>
              ` : ""}
            </div>
            <div class="kds-footer-btn-grid">
              ${counts.pending > 0 ? `
                <button type="button" class="btn-footer-cta chip-outline" onclick="KitchenController.advanceAllTicketUnits('${ticket.id}', 'pending', 'preparing')">
                  Start All
                </button>
              ` : ""}
              ${counts.preparing > 0 ? `
                <button type="button" class="btn-footer-cta chip-primary-dark" onclick="KitchenController.advanceAllTicketUnits('${ticket.id}', 'preparing', 'ready')">
                  Ready All
                </button>
              ` : ""}
              ${counts.ready > 0 && counts.pending === 0 && counts.preparing === 0 ? `
                <button type="button" class="btn-footer-cta chip-primary-dark" style="grid-column: ${counts.preparing > 0 ? 'auto' : '1 / -1'};" onclick="KitchenController.serveAllTicketUnits('${ticket.id}')">
                  Serve All
                </button>
              ` : (counts.ready > 0 && counts.pending === 0 ? `
                <button type="button" class="btn-footer-cta chip-outline" onclick="KitchenController.serveAllTicketUnits('${ticket.id}')">
                  Serve Ready
                </button>
              ` : "")}
              ${isServed ? `
                <button type="button" class="btn-footer-cta chip-outline" style="grid-column: 1 / -1;" onclick="KitchenController.recallTicket('${ticket.id}')">
                  ↺ Recall Ticket
                </button>
              ` : ""}
            </div>
          </div>
        </div>
      `;
    });

    grid.innerHTML = html;

    if (this._lastRevertedKey) {
      setTimeout(() => {
        this._lastRevertedKey = null;
      }, 500);
    }
  },

  advanceUnit(ticketId, itemIdx, fromStatus, toStatus, count = 1) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (!ticket || !ticket.items || !ticket.items[itemIdx]) return;

    const item = ticket.items[itemIdx];
    if (!item.units) {
      item.units = { pending: item.qty || 1, preparing: 0, ready: 0, served: 0 };
    }

    const available = item.units[fromStatus] || 0;
    const moveCount = Math.min(count, available);
    if (moveCount <= 0) return;

    // Snapshot full ticket state BEFORE mutating when serving
    if (toStatus === "served") {
      State.lastServedUndo = {
        ticketId: ticket.id,
        tableId: ticket.table_id,
        previousItems: JSON.parse(JSON.stringify(ticket.items || [])),
        previousStatus: ticket.status,
        timestamp: Date.now()
      };
    }

    item.units[fromStatus] -= moveCount;
    item.units[toStatus] = (item.units[toStatus] || 0) + moveCount;

    if (toStatus === "preparing" && !ticket.prep_started_at) {
      ticket.prep_started_at = new Date().toISOString();
    }
    if (toStatus === "ready") {
      ticket.last_ready_at = new Date().toISOString();
      KitchenAudioEngine.playChime();
    }
    if (toStatus === "served") {
      this.showUndoToast(`Served ${moveCount}x ${item.name}`);
    }

    this.recalculateTicketOverallStatus(ticket);

    // Sync line-item units back to table in activeTables
    if (ticket.table_id && State.activeTables[ticket.table_id]) {
      const tbl = State.activeTables[ticket.table_id];
      const match = (tbl.items || []).find(it => (it.id && item.id && it.id === item.id) || (typeof PosController !== "undefined" && PosController.isSameDishLineItem ? PosController.isSameDishLineItem(it, item) : (it.name === item.name && it.variantName === item.variantName)));
      if (match) {
        match.units = { ...item.units };
      }
      StorageController.pushActiveTables(ticket.table_id);
    }

    StorageController.pushKitchenTickets(ticket);
    this.renderKds();
    PosController.updateReadyFoodBadge();
    if (typeof PosController !== "undefined" && State.activeTableId === ticket.table_id && State.posView === "order") {
      PosController.renderCart();
    }
  },

  revertUnit(ticketId, itemIdx, currentStatus, count = 1) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (!ticket || !ticket.items || !ticket.items[itemIdx]) return;

    const item = ticket.items[itemIdx];
    if (!item.units) return;

    let targetStatus = null;
    if (currentStatus === "ready") targetStatus = "preparing";
    else if (currentStatus === "preparing") targetStatus = "pending";
    else if (currentStatus === "served") targetStatus = "ready";

    if (!targetStatus) return;

    const available = item.units[currentStatus] || 0;
    const moveCount = Math.min(count, available);
    if (moveCount <= 0) return;

    item.units[currentStatus] -= moveCount;
    item.units[targetStatus] = (item.units[targetStatus] || 0) + moveCount;

    this.recalculateTicketOverallStatus(ticket);

    // Sync line-item units back to table in activeTables
    if (ticket.table_id && State.activeTables[ticket.table_id]) {
      const tbl = State.activeTables[ticket.table_id];
      const match = (tbl.items || []).find(it => (it.id && item.id && it.id === item.id) || (typeof PosController !== "undefined" && PosController.isSameDishLineItem ? PosController.isSameDishLineItem(it, item) : (it.name === item.name && it.variantName === item.variantName)));
      if (match) {
        match.units = { ...item.units };
      }
      StorageController.pushActiveTables(ticket.table_id);
    }

    KitchenAudioEngine.playStepBack();
    StorageController.pushKitchenTickets(ticket);
    this.renderKds();
    if (typeof PosController !== "undefined") {
      PosController.updateReadyFoodBadge();
      if (State.activeTableId === ticket.table_id && State.posView === "order") {
        PosController.renderCart();
      }
    }

    const stageNames = { pending: "Pending", preparing: "Cooking", ready: "Ready", served: "Served" };
    if (typeof UIController !== "undefined" && UIController.showToast) {
      UIController.showToast(`↺ Reverted ${moveCount}x ${item.name} back to ${stageNames[targetStatus]}`, "info");
    }
  },

  printKotSlipById(ticketId) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (ticket) {
      this.printKotSlip(ticket);
    }
  },

  advanceAllTicketUnits(ticketId, fromStatus, toStatus) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (!ticket) return;

    const previousItemsSnapshot = JSON.parse(JSON.stringify(ticket.items || []));
    const previousStatusSnapshot = ticket.status;

    let movedAny = false;
    (ticket.items || []).forEach(item => {
      if (!item.units) item.units = { pending: item.qty || 1, preparing: 0, ready: 0, served: 0 };
      const avail = item.units[fromStatus] || 0;
      if (avail > 0) {
        item.units[fromStatus] -= avail;
        item.units[toStatus] = (item.units[toStatus] || 0) + avail;
        movedAny = true;
      }
    });

    if (movedAny) {
      if (toStatus === "served") {
        State.lastServedUndo = {
          ticketId: ticket.id,
          tableId: ticket.table_id,
          previousItems: previousItemsSnapshot,
          previousStatus: previousStatusSnapshot,
          timestamp: Date.now()
        };
        this.showUndoToast(`Served all items on ${ticket.table_name || 'ticket'}`);
      } else if (toStatus === "ready") {
        KitchenAudioEngine.playChime();
      }

      this.recalculateTicketOverallStatus(ticket);

      if (ticket.table_id && State.activeTables[ticket.table_id]) {
        const tbl = State.activeTables[ticket.table_id];
        (ticket.items || []).forEach(ticketItem => {
          const match = (tbl.items || []).find(it => PosController.isSameDishLineItem(it, ticketItem));
          if (match) {
            match.units = { ...ticketItem.units };
          }
        });
        StorageController.pushActiveTables(ticket.table_id);
      }

      StorageController.pushKitchenTickets(ticket);
      this.renderKds();
      PosController.updateReadyFoodBadge();
      if (typeof PosController !== "undefined" && State.activeTableId === ticket.table_id && State.posView === "order") {
        PosController.renderCart();
      }
    }
  },

  serveAllTicketUnits(ticketId) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (!ticket) return;

    // Snapshot complete ticket state BEFORE modifying any items
    State.lastServedUndo = {
      ticketId: ticket.id,
      tableId: ticket.table_id,
      previousItems: JSON.parse(JSON.stringify(ticket.items || [])),
      previousStatus: ticket.status,
      timestamp: Date.now()
    };

    let totalServed = 0;
    (ticket.items || []).forEach(item => {
      if (!item.units) item.units = { pending: item.qty || 1, preparing: 0, ready: 0, served: 0 };
      const unserved = (item.units.pending || 0) + (item.units.preparing || 0) + (item.units.ready || 0);
      if (unserved > 0) {
        item.units.pending = 0;
        item.units.preparing = 0;
        item.units.ready = 0;
        item.units.served = (item.units.served || 0) + unserved;
        totalServed += unserved;
      }
    });

    this.recalculateTicketOverallStatus(ticket);

    // Sync all dishes back to table in activeTables
    if (ticket.table_id && State.activeTables[ticket.table_id]) {
      const tbl = State.activeTables[ticket.table_id];
      (ticket.items || []).forEach(ticketItem => {
        const match = (tbl.items || []).find(it => PosController.isSameDishLineItem(it, ticketItem));
        if (match) {
          match.units = { ...ticketItem.units };
        }
      });
      StorageController.pushActiveTables(ticket.table_id);
    }

    StorageController.pushKitchenTickets(ticket);
    this.renderKds();
    PosController.updateReadyFoodBadge();

    if (typeof PosController !== "undefined" && State.activeTableId === ticket.table_id && State.posView === "order") {
      PosController.renderCart();
    }

    this.showUndoToast(`Served all items on ${ticket.table_name || 'ticket'}`);
  },

  showUndoToast(msg) {
    const toast = document.getElementById("kitchenUndoToast");
    const msgEl = document.getElementById("kdsUndoMsg");
    const btnUndo = document.getElementById("btnKitchenUndo");
    if (!toast || !btnUndo) return;

    if (this.undoTimer) clearInterval(this.undoTimer);
    this.undoSecondsLeft = 5;

    if (msgEl) msgEl.textContent = msg;
    btnUndo.textContent = `Undo (${this.undoSecondsLeft}s)`;
    toast.style.display = "flex";

    this.undoTimer = setInterval(() => {
      this.undoSecondsLeft--;
      if (this.undoSecondsLeft > 0) {
        btnUndo.textContent = `Undo (${this.undoSecondsLeft}s)`;
      } else {
        clearInterval(this.undoTimer);
        toast.style.display = "none";
        State.lastServedUndo = null;
      }
    }, 1000);
  },

  executeUndo() {
    if (!State.lastServedUndo) return;
    const { ticketId, tableId, previousItems, previousStatus } = State.lastServedUndo;
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (ticket && Array.isArray(previousItems)) {
      // 1. Restore complete previous items
      ticket.items = JSON.parse(JSON.stringify(previousItems));
      if (previousStatus) {
        ticket.status = previousStatus;
      }
      this.recalculateTicketOverallStatus(ticket);

      // 2. Sync all restored units back to table in activeTables
      const effectiveTableId = tableId || ticket.table_id;
      if (effectiveTableId && State.activeTables[effectiveTableId]) {
        const tbl = State.activeTables[effectiveTableId];
        (ticket.items || []).forEach(ticketItem => {
          const match = (tbl.items || []).find(it => PosController.isSameDishLineItem(it, ticketItem));
          if (match) {
            match.units = { ...ticketItem.units };
          }
        });
        StorageController.pushActiveTables(effectiveTableId);
      }

      StorageController.pushKitchenTickets(ticket);
      this.renderKds();
      PosController.updateReadyFoodBadge();

      if (typeof PosController !== "undefined" && State.activeTableId === effectiveTableId && State.posView === "order") {
        PosController.renderCart();
      }

      if (typeof UIController !== "undefined" && UIController.showToast) {
        UIController.showToast("Restored served items", "success");
      }
    }

    const toast = document.getElementById("kitchenUndoToast");
    if (toast) toast.style.display = "none";
    if (this.undoTimer) clearInterval(this.undoTimer);
    State.lastServedUndo = null;
  },

  recallTicket(ticketId) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (!ticket) return;

    let movedAny = false;
    (ticket.items || []).forEach(item => {
      if (!item.units) item.units = { pending: 0, preparing: 0, ready: 0, served: item.qty || 1 };
      const servedUnits = item.units.served || 0;
      if (servedUnits > 0) {
        item.units.ready = (item.units.ready || 0) + servedUnits;
        item.units.served = 0;
        movedAny = true;
      }
    });

    if (movedAny) {
      ticket.status = "all_ready";
      ticket.updated_at = new Date().toISOString();

      if (ticket.table_id && State.activeTables[ticket.table_id]) {
        const tbl = State.activeTables[ticket.table_id];
        (ticket.items || []).forEach(ticketItem => {
          const match = (tbl.items || []).find(it => (typeof PosController !== "undefined" && PosController.isSameDishLineItem) ? PosController.isSameDishLineItem(it, ticketItem) : (it.name === ticketItem.name));
          if (match) {
            match.units = { ...ticketItem.units };
          }
        });
        StorageController.pushActiveTables(ticket.table_id);
      }

      StorageController.pushKitchenTickets(ticket);
      this.renderKds();
      if (typeof PosController !== "undefined") {
        PosController.updateReadyFoodBadge();
        if (State.activeTableId === ticket.table_id && State.posView === "order") {
          PosController.renderCart();
        }
      }

      if (typeof UIController !== "undefined" && UIController.showToast) {
        UIController.showToast(`Recalled ${ticket.table_name || 'ticket'} back to Ready`, "info");
      }
    }
  },

  flagItemCancellation(tableId, item, stage, count = 1) {
    if (!count || count <= 0) return;
    let ticket = State.kitchenTickets.find(t => t.table_id === tableId && t.status !== "served");
    if (!ticket) return;

    if (!Array.isArray(ticket.cancellations)) {
      ticket.cancellations = [];
    }

    const stageLabel = stage === "preparing" ? "While In-Prep" : "While Ready";
    const existing = ticket.cancellations.find(c => c.name === item.name);
    if (existing) {
      existing.qty = (existing.qty || 1) + count;
      existing.stage = stageLabel;
      existing.timestamp = new Date().toISOString();
    } else {
      ticket.cancellations.push({
        name: item.name,
        qty: count,
        stage: stageLabel,
        timestamp: new Date().toISOString()
      });
    }

    KitchenAudioEngine.playCancelWarning();
    StorageController.pushKitchenTickets(ticket);
    this.renderKds();
  },

  dismissCancellation(ticketId, cIdx) {
    const ticket = State.kitchenTickets.find(t => t.id === ticketId);
    if (ticket && Array.isArray(ticket.cancellations)) {
      ticket.cancellations.splice(cIdx, 1);
      const counts = this.getTicketActiveUnitsCount(ticket);
      if (counts.totalActive === 0 && ticket.cancellations.length === 0) {
        ticket.status = "served";
        ticket.updated_at = new Date().toISOString();
        State.kitchenTickets = State.kitchenTickets.filter(t => t.id !== ticketId);
        StorageController.pushKitchenTickets(null, ticketId);
      } else {
        StorageController.pushKitchenTickets(ticket);
      }
      this.renderKds();
    }
  },

  createOrUpdateTicket(tableId, isPrint = false, options = {}) {
    const tableData = State.activeTables[tableId];
    if (!tableData || !Array.isArray(tableData.items) || tableData.items.length === 0) {
      alert("Cart has no items to send to the kitchen.");
      return null;
    }

    // Find existing un-served, un-cancelled ticket for this table, or create new
    let ticket = State.kitchenTickets.find(t => 
      t.table_id === tableId && 
      t.status !== "served" && 
      t.status !== "cancelled"
    );
    const isNewTicket = !ticket;

    if (isNewTicket) {
      let maxKotNum = 0;
      (State.kitchenTickets || []).forEach(t => {
        const m = (t.ticket_number || "").match(/KOT-(\d+)/);
        if (m) maxKotNum = Math.max(maxKotNum, parseInt(m[1], 10));
      });
      (State.ordersHistory || []).forEach(o => {
        const m = (o.ticket_number || o.kot_number || "").match(/KOT-(\d+)/);
        if (m) maxKotNum = Math.max(maxKotNum, parseInt(m[1], 10));
      });
      const nextKotNum = (maxKotNum + 1).toString().padStart(3, "0");

      const effectiveCreatedAt = tableData.startedAt || new Date().toISOString();
      ticket = {
        id: `kot_${Date.now()}`,
        ticket_number: `KOT-${nextKotNum}`,
        order_id: null,
        table_id: tableId,
        table_name: State.activeTableObj ? State.activeTableObj.name : (tableId || "Quick Order"),
        order_type: tableData.orderType || "dine-in",
        customer_phone: "Guest",
        items: [],
        chef_notes: tableData.chefNotes || "",
        status: "queued",
        created_at: effectiveCreatedAt,
        updated_at: new Date().toISOString()
      };
      if (!tableData.startedAt) {
        tableData.startedAt = effectiveCreatedAt;
      }
      State.kitchenTickets.unshift(ticket);
    } else {
      if (!tableData.startedAt) {
        tableData.startedAt = ticket.created_at;
      }
      ticket.order_type = tableData.orderType || ticket.order_type || "dine-in";
      ticket.chef_notes = tableData.chefNotes || ticket.chef_notes || "";
      ticket.updated_at = new Date().toISOString();
    }

    // Line-Item Unit reconciliation (Add-ons / Repeat order diffing)
    tableData.items.forEach(cartItem => {
      if (!cartItem.units) {
        cartItem.units = { pending: cartItem.qty || 1, preparing: 0, ready: 0, served: 0 };
      }

      let ticketItem = ticket.items.find(ti => PosController.isSameDishLineItem(ti, cartItem));
      if (!ticketItem) {
        ticketItem = {
          id: cartItem.id || `it_${Date.now()}_${Math.random()}`,
          dishId: cartItem.dishId,
          name: cartItem.name,
          variantName: cartItem.variantName || "",
          addons: cartItem.addons || [],
          unitPrice: cartItem.unitPrice || 0,
          qty: cartItem.qty || 1,
          giftQty: (cartItem.giftQty !== undefined) ? cartItem.giftQty : (cartItem.isGift ? (cartItem.qty || 1) : 0),
          isGift: Boolean((cartItem.giftQty > 0) || cartItem.isGift),
          units: { ...cartItem.units }
        };
        ticket.items.push(ticketItem);
      } else {
        // Bi-directional gift sync (fixes sticky gift latch bug)
        ticketItem.giftQty = (cartItem.giftQty !== undefined) ? cartItem.giftQty : (cartItem.isGift ? (cartItem.qty || 1) : 0);
        ticketItem.isGift = Boolean(ticketItem.giftQty > 0);

        const ticketTotalQty = (ticketItem.units.pending || 0) + (ticketItem.units.preparing || 0) + (ticketItem.units.ready || 0) + (ticketItem.units.served || 0);
        const diff = (cartItem.qty || 1) - ticketTotalQty;
        if (diff > 0) {
          ticketItem.units.pending = (ticketItem.units.pending || 0) + diff;
          ticketItem.qty = (ticketItem.qty || 0) + diff;
          cartItem.units.pending = ticketItem.units.pending;
        } else if (diff < 0) {
          let toReduce = -diff;
          if ((ticketItem.units.pending || 0) >= toReduce) {
            ticketItem.units.pending -= toReduce;
            toReduce = 0;
          } else {
            toReduce -= (ticketItem.units.pending || 0);
            ticketItem.units.pending = 0;
          }
          ticketItem.qty = cartItem.qty;
          cartItem.units.pending = ticketItem.units.pending;
        }
      }
    });

    // Filter out ticket items that were deleted from cart and only had pending units
    ticket.items = ticket.items.filter(ticketItem => {
      const match = tableData.items.find(ci => PosController.isSameDishLineItem(ci, ticketItem));
      if (!match) {
        const nonPending = ((ticketItem.units && ticketItem.units.preparing) || 0) +
                           ((ticketItem.units && ticketItem.units.ready) || 0) +
                           ((ticketItem.units && ticketItem.units.served) || 0);
        if (nonPending === 0) {
          return false;
        }
      }
      return true;
    });

    this.recalculateTicketOverallStatus(ticket);
    KitchenAudioEngine.playChime();
    StorageController.pushKitchenTickets(ticket, null, options);
    StorageController.pushActiveTables(tableId, null, options);
    this.renderKds();
    PosController.updateReadyFoodBadge();

    if (isPrint) {
      this.printKotSlip(ticket);
    }

    return ticket;
  },

  printKotSlip(ticket) {
    if (!ticket) return;
    const paperWidth = State.paperSize === "58mm" ? "58mm" : "80mm";
    
    let itemsText = "";
    (ticket.items || []).forEach(it => {
      const addons = (it.addons && it.addons.length > 0) ? it.addons.map(a => a.name).join(", ") : "";
      const itemGiftQty = (it.giftQty !== undefined) ? it.giftQty : (it.isGift ? (it.qty || 1) : 0);
      let giftNote = "";
      if (itemGiftQty > 0) {
        giftNote = itemGiftQty >= (it.qty || 1)
          ? ` <span style="font-size: 11px; font-weight: 900;">[🎁 COMPLIMENTARY]</span>`
          : ` <span style="font-size: 11px; font-weight: 900;">[🎁 ${itemGiftQty}x COMPLIMENTARY]</span>`;
      }
      itemsText += `
        <tr>
          <td style="padding: 4px 0; font-weight: 800; font-size: 13px;">${it.qty}x ${it.name}${giftNote}</td>
        </tr>
        ${it.variantName ? `<tr><td style="font-size: 11px; color: #444; padding-left: 12px;">Size: ${it.variantName}</td></tr>` : ""}
        ${addons ? `<tr><td style="font-size: 11px; color: #444; padding-left: 12px;">+ ${addons}</td></tr>` : ""}
      `;
    });

    const slipHtml = `
      <div style="font-family: monospace; padding: 10px; width: ${paperWidth === '58mm' ? '200px' : '280px'}; margin: 0 auto; color: #000;">
        <div style="text-align: center; font-weight: 900; font-size: 16px; border-bottom: 2px dashed #000; padding-bottom: 6px; margin-bottom: 6px;">
          *** KITCHEN ORDER TICKET ***
        </div>
        <div style="font-size: 12px; margin-bottom: 4px;"><strong>Ticket:</strong> #${ticket.ticket_number || ticket.id}</div>
        <div style="font-size: 14px; font-weight: 800; margin-bottom: 4px;"><strong>Table:</strong> ${ticket.table_name || 'Takeaway'}</div>
        <div style="font-size: 11px; margin-bottom: 4px;"><strong>Type:</strong> ${(ticket.order_type || 'Dine-In').toUpperCase()}</div>
        <div style="font-size: 11px; margin-bottom: 6px; border-bottom: 1px dashed #000; padding-bottom: 4px;">
          <strong>Time:</strong> ${new Date(ticket.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
          ${itemsText}
        </table>
        ${ticket.chef_notes ? `
          <div style="border: 1.5px solid #000; padding: 6px; font-size: 11px; margin-top: 6px; font-weight: 800;">
            👨‍🍳 NOTE: ${ticket.chef_notes}
          </div>
        ` : ""}
        <div style="text-align: center; border-top: 2px dashed #000; padding-top: 6px; margin-top: 8px; font-size: 11px; font-weight: 700;">
          --- KITCHEN COPY ---
        </div>
      </div>
    `;

    if (State.printerName) {
      alert(`KOT Ticket #${ticket.ticket_number} sent to Bluetooth printer "${State.printerName}" (${paperWidth}).`);
      return;
    }

    const receiptContainer = document.getElementById("receiptPaperContainer");
    if (receiptContainer) {
      receiptContainer.innerHTML = slipHtml;
      UIController.openModal("modalReceiptPreview");
    }
  },

  handleIncomingTicket(eventType, newTicket, oldTicket) {
    if (eventType === "INSERT") {
      // Table-level Singleton purge: Remove any older unserved tickets for this physical table
      if (newTicket.table_id && newTicket.status !== "served" && newTicket.status !== "cancelled") {
        State.kitchenTickets = State.kitchenTickets.filter(t => 
          !(t.table_id === newTicket.table_id && t.id !== newTicket.id && t.status !== "served" && t.status !== "cancelled")
        );
      }

      const idx = State.kitchenTickets.findIndex(t => t.id === newTicket.id);
      if (idx >= 0) {
        State.kitchenTickets[idx] = newTicket;
      } else {
        State.kitchenTickets.unshift(newTicket);
        // Play acoustic dual-harmonic chime on Kitchen Display
        KitchenAudioEngine.playChime();
        if (typeof UIController !== "undefined") {
          UIController.showToast(`🍳 New Order for ${newTicket.table_name || 'Table'}!`, "info");
        }
      }
    } else if (eventType === "UPDATE") {
      // Table-level Singleton purge: Remove any older unserved tickets for this physical table
      if (newTicket.table_id && newTicket.status !== "served" && newTicket.status !== "cancelled") {
        State.kitchenTickets = State.kitchenTickets.filter(t => 
          !(t.table_id === newTicket.table_id && t.id !== newTicket.id && t.status !== "served" && t.status !== "cancelled")
        );
      }

      const idx = State.kitchenTickets.findIndex(t => t.id === newTicket.id);
      const prevTicket = idx >= 0 ? State.kitchenTickets[idx] : null;

      if (idx >= 0) {
        State.kitchenTickets[idx] = newTicket;
      } else {
        State.kitchenTickets.unshift(newTicket);
      }

      // Check for incoming cancellation alerts
      if (Array.isArray(newTicket.cancellations) && (!prevTicket || (newTicket.cancellations.length > (prevTicket.cancellations || []).length))) {
        KitchenAudioEngine.playCancelWarning();
        if (typeof UIController !== "undefined") {
          UIController.showToast(`⚠️ Item Cancelled on ${newTicket.table_name || 'Ticket'}!`, "warning");
        }
      }
    } else if (eventType === "DELETE") {
      const delId = (oldTicket && oldTicket.id) || (newTicket && newTicket.id);
      if (delId) {
        State.kitchenTickets = State.kitchenTickets.filter(t => t.id !== delId);
      }
    }

    StorageController.saveLocal("kitchen_tickets", State.kitchenTickets);
    this.renderKds();
    if (typeof PosController !== "undefined") {
      PosController.updateReadyFoodBadge();
      if (newTicket && newTicket.table_id && newTicket.status !== "served" && newTicket.status !== "cancelled" && State.activeTables[newTicket.table_id]) {
        const tbl = State.activeTables[newTicket.table_id];
        if (Array.isArray(tbl.items) && tbl.items.length > 0 && !tbl.startedAt) {
          const counts = KitchenController.getTicketActiveUnitsCount(newTicket);
          if (counts.totalActive > 0 && newTicket.created_at && !isNaN(new Date(newTicket.created_at).getTime())) {
            tbl.startedAt = newTicket.created_at;
            StorageController.saveLocal("active_tables", State.activeTables);
            if (State.posView === "tables") {
              PosController.renderTableGrid();
            }
          }
        }
      }
      if (newTicket && newTicket.table_id && State.activeTableId === newTicket.table_id && State.posView === "order") {
        PosController.syncUnitsFromTicket(newTicket);
      }
    }
  }
};
if (typeof window !== "undefined") {
  window.KitchenController = KitchenController;
}
