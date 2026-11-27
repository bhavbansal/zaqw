// --------------------------------------------------------------------------
// 4. STORAGE & SUPABASE SYNC CONTROLLER
// --------------------------------------------------------------------------
const StorageController = {
  init() {
    // 1. Load from localStorage first (Instant offline readiness)
    this.loadFromLocal();
    
    // 2. Fetch remote from Supabase if connected
    if (isSupabaseConfigured && supabaseClient) {
      this.syncFromSupabase();
    }

    // 3. Initialize Real-Time Sync Controller (Dual-layer BroadcastChannel + Supabase Realtime)
    RealtimeSyncController.init();

    // 4. Flush any pending debounces before tab close/reload
    window.addEventListener("beforeunload", () => {
      this.flushAllPendingPushes();
    });
  },

  // ------------------------------------------------------------------------
  // CONCURRENCY, DEBOUNCING & MUTEX SERIALIZATION ENGINE
  // ------------------------------------------------------------------------
  _debounceTimers: {
    tables: {},
    tickets: {}
  },
  _inFlight: {
    tables: {},
    tickets: {}
  },
  _pendingNext: {
    tables: {},
    tickets: {}
  },
  _meta: {
    tables: {},
    tickets: {}
  },

  markDirty(category, id) {
    if (!id) return;
    if (!this._meta[category]) this._meta[category] = {};
    if (!this._meta[category][id]) {
      this._meta[category][id] = { localRev: 0, lastPushedAt: 0, lastPushedRev: 0, hasPendingEdits: false };
    }
    this._meta[category][id].localRev++;
    this._meta[category][id].hasPendingEdits = true;
    this._meta[category][id].lastEditTime = Date.now();
  },

  markPushed(category, id, rev, pushTimestamp) {
    if (!id || !this._meta[category] || !this._meta[category][id]) return;
    this._meta[category][id].lastPushedRev = rev;
    this._meta[category][id].lastPushedAt = pushTimestamp || Date.now();
    if (this._meta[category][id].localRev <= rev) {
      this._meta[category][id].hasPendingEdits = false;
    }
  },

  isSelfOrStaleEcho(category, id, payload) {
    if (!id || !this._meta[category]) return false;
    const meta = this._meta[category][id];

    // 1. If local debounce timer is currently active for this item, user is mid-burst editing!
    if (this._debounceTimers[category] && this._debounceTimers[category][id]) {
      return true; // Ignore incoming echo!
    }

    // 2. If an HTTP push is currently in flight for this item
    if (this._inFlight[category] && this._inFlight[category][id]) {
      return true; // Ignore incoming echo!
    }

    if (!meta) return false;

    // 3. If there are unsaved local edits that are newer than what was pushed
    if (meta.hasPendingEdits && meta.localRev > meta.lastPushedRev) {
      return true; // Ignore incoming echo!
    }

    // 4. Compare remote record's updated_at timestamp with our lastPushedAt
    const newRecord = (payload && payload.new) || {};
    if (newRecord.updated_at && meta.lastPushedAt) {
      const remoteTime = new Date(newRecord.updated_at).getTime();

      // If remote record is strictly older than our latest pushed revision, it is obsolete/stale!
      if (remoteTime < meta.lastPushedAt) {
        return true;
      }

      // If remote record was updated within the push echo window (within 2s of our push)
      if (remoteTime <= meta.lastPushedAt + 2000 && (Date.now() - meta.lastPushedAt < 10000)) {
        if (category === "tables" && State.activeTables[id]) {
          const localTbl = State.activeTables[id];
          const localItems = localTbl.items || [];
          const incomingItems = newRecord.cart_items || [];
          if (localItems.length === incomingItems.length) {
            const allMatch = localItems.every((it, idx) => {
              const inc = incomingItems[idx];
              return inc && (it.id === inc.id || it.name === inc.name) && it.qty === inc.qty;
            });
            if (allMatch) return true; // Confirmed echo of our own table write!
          }
        } else if (category === "tickets") {
          const localTkt = (State.kitchenTickets || []).find(t => t.id === id);
          if (localTkt) {
            const localItems = localTkt.items || [];
            const incomingItems = newRecord.items || [];
            if (localItems.length === incomingItems.length) {
              const allMatch = localItems.every((it, idx) => {
                const inc = incomingItems[idx];
                return inc && (it.id === inc.id || it.name === inc.name) && it.qty === inc.qty;
              });
              if (allMatch) return true; // Confirmed echo of our own ticket write!
            }
          }
        }
      }
    }

    return false;
  },

  flushPendingPushesForTable(tableId) {
    if (!tableId) return;
    if (this._debounceTimers.tables[tableId]) {
      clearTimeout(this._debounceTimers.tables[tableId]);
      delete this._debounceTimers.tables[tableId];
      this._dispatchPushActiveTable(tableId);
    }
  },

  flushAllPendingPushes() {
    Object.keys(this._debounceTimers.tables).forEach(tId => {
      this.flushPendingPushesForTable(tId);
    });
    Object.keys(this._debounceTimers.tickets).forEach(tkId => {
      if (this._debounceTimers.tickets[tkId]) {
        clearTimeout(this._debounceTimers.tickets[tkId]);
        delete this._debounceTimers.tickets[tkId];
        const ticketObj = (State.kitchenTickets || []).find(t => t.id === tkId);
        this._dispatchPushKitchenTickets(ticketObj);
      }
    });
  },

  loadFromLocal() {
    try {
      const s = localStorage.getItem("pos_settings");
      if (s) {
        const loaded = JSON.parse(s);
        if (loaded.name === "Bistro Gourmet") {
          loaded.name = "";
          loaded.phone = "";
          loaded.address = "";
        }
        State.settings = { ...DEFAULT_SETTINGS, ...loaded };
      } else {
        State.settings = { ...DEFAULT_SETTINGS };
      }
      this.saveLocal("settings", State.settings);

      const sec = localStorage.getItem("pos_sections");
      if (sec) {
        const loadedSec = JSON.parse(sec);
        State.sections = (Array.isArray(loadedSec) ? loadedSec : []).filter(
          s => s.id !== "sec_main" && s.id !== "sec_ac"
        );
      } else {
        State.sections = [];
      }
      this.saveLocal("sections", State.sections);

      const m = localStorage.getItem("pos_menu_tree");
      if (m) {
        const loadedMenu = JSON.parse(m);
        const demoCatIds = ["cat_starters", "cat_pizzas", "cat_beverages"];
        const isDemo = Array.isArray(loadedMenu) && loadedMenu.some(n => demoCatIds.includes(n.id));
        State.menuTree = isDemo ? [] : loadedMenu;
      } else {
        State.menuTree = [];
      }
      this.saveLocal("menu_tree", State.menuTree);

      const c = localStorage.getItem("pos_combos");
      if (c) {
        const loadedCombos = JSON.parse(c);
        const demoComboIds = ["combo_1", "combo_2"];
        const isDemo = Array.isArray(loadedCombos) && loadedCombos.some(combo => demoComboIds.includes(combo.id));
        State.combos = isDemo ? [] : loadedCombos;
      } else {
        State.combos = [];
      }
      this.saveLocal("combos", State.combos);

      const at = localStorage.getItem("pos_active_tables");
      State.activeTables = at ? JSON.parse(at) : {};
      // Sanitize and consolidate duplicate line items per table on boot
      if (State.activeTables && typeof State.activeTables === "object") {
        Object.values(State.activeTables).forEach(table => {
          if (table && Array.isArray(table.items) && table.items.length > 1) {
            const consolidated = [];
            let hadDupes = false;
            for (const item of table.items) {
              const existing = consolidated.find(c => {
                const matchDish = (c.dishId && item.dishId)
                  ? (c.dishId === item.dishId)
                  : (c.name && item.name && c.name.trim().toLowerCase() === item.name.trim().toLowerCase());
                const matchVariant = (c.variantName || "").trim().toLowerCase() === (item.variantName || "").trim().toLowerCase();
                const a1 = c.addons || [];
                const a2 = item.addons || [];
                const matchAddons = a1.length === a2.length &&
                  a1.map(x => `${x.id || x.name || ''}:${x.price || 0}`).sort().join('|') ===
                  a2.map(x => `${x.id || x.name || ''}:${x.price || 0}`).sort().join('|');
                return matchDish && matchVariant && matchAddons;
              });
              if (existing) {
                hadDupes = true;
                existing.qty = (existing.qty || 1) + (item.qty || 1);
                existing.giftQty = (existing.giftQty || 0) + (item.giftQty || (item.isGift ? (item.qty || 1) : 0));
                existing.isGift = (existing.giftQty > 0);
              } else {
                consolidated.push({
                  ...item,
                  qty: item.qty || 1,
                  giftQty: (item.giftQty !== undefined) ? item.giftQty : (item.isGift ? (item.qty || 1) : 0),
                  isGift: (item.giftQty > 0 || item.isGift)
                });
              }
            }
            if (hadDupes) {
              table.items = consolidated;
            }
            if (table.items && table.items.length > 0) {
              // Recalculate subtotal
              let subtotal = 0;
              table.items.forEach(it => {
                const totalQty = it.qty || 1;
                const giftQty = (it.giftQty !== undefined) ? it.giftQty : (it.isGift ? totalQty : 0);
                const chargeableQty = Math.max(0, totalQty - giftQty);
                subtotal += it.unitPrice * chargeableQty;
              });
              table.subtotal = subtotal;
              let discount = 0;
              if (table.discountType === "percent") {
                discount = (subtotal * (table.discountValue || 0)) / 100;
              } else if (table.discountType === "flat") {
                discount = table.discountValue || 0;
              }
              discount = Math.min(discount, subtotal);
              table.calculatedDiscount = discount;
              const afterDiscount = Math.max(0, subtotal - discount);
              if (table.taxRate === 5 || table.taxRate === undefined) {
                table.taxRate = 0;
              }
              const taxRate = table.taxRate !== undefined ? table.taxRate : 0;
              const tax = (afterDiscount * taxRate) / 100;
              table.calculatedTax = tax;
              table.grandTotal = afterDiscount + tax;
            }
          }
        });
        this.saveLocal("active_tables", State.activeTables);
      }

      const vo = localStorage.getItem("pos_voided_orders");
      if (vo) {
        try {
          const loadedVoided = JSON.parse(vo);
          State.voidedOrders = Array.isArray(loadedVoided) ? loadedVoided : [];
        } catch (e) {
          State.voidedOrders = [];
        }
      } else {
        State.voidedOrders = [];
      }

      const oh = localStorage.getItem("pos_orders_history");
      if (oh) {
        const loadedOrders = JSON.parse(oh);
        const cleaned = (Array.isArray(loadedOrders) ? loadedOrders : []).filter(
          o => !["ord_1001", "ord_1002", "ord_1003", "ord_1004", "ord_1005"].includes(o.id)
        );
        State.ordersHistory = cleaned.filter(o => !o.is_voided && o.status !== "voided");
        // Ensure any stray voided records in orders_history are transferred to voidedOrders
        const strayVoided = cleaned.filter(o => o.is_voided === true || o.status === "voided");
        strayVoided.forEach(sv => {
          if (!State.voidedOrders.some(v => String(v.id) === String(sv.id))) {
            State.voidedOrders.unshift(sv);
          }
        });
      } else {
        State.ordersHistory = [];
      }
      this.saveLocal("orders_history", State.ordersHistory);
      this.saveLocal("voided_orders", State.voidedOrders);

      const kt = localStorage.getItem("pos_kitchen_tickets");
      if (kt) {
        try {
          State.kitchenTickets = JSON.parse(kt) || [];
        } catch (e) {
          State.kitchenTickets = [];
        }
      } else {
        State.kitchenTickets = [];
      }
      this.saveLocal("kitchen_tickets", State.kitchenTickets);
    } catch (e) {
      console.error("Local storage load error:", e);
    }
  },

  saveLocal(key, data) {
    try {
      localStorage.setItem(`pos_${key}`, JSON.stringify(data));
    } catch (e) {
      console.error(`Failed to save ${key} locally:`, e);
    }
  },

  async syncFromSupabase() {
    const statusDot = document.getElementById("statusDot");
    const statusText = document.getElementById("connectionStatus");
    if (statusText) statusText.textContent = "Connected";
    if (statusDot) statusDot.style.backgroundColor = "var(--color-success)";

    try {
      // 1. Settings
      const { data: setRow } = await supabaseClient.from("restaurant_settings").select("*").eq("id", 1).single();
      if (setRow) {
        if (setRow.name === "Bistro Gourmet") {
          setRow.name = "";
          setRow.phone = "";
          setRow.address = "";
          supabaseClient.from("restaurant_settings").update({ name: "", phone: "", address: "" }).eq("id", 1).catch(() => {});
        }
        State.settings = { ...State.settings, ...setRow };
        this.saveLocal("settings", State.settings);
        ThemeController.applyTheme(State.settings.active_theme);
        ThemeController.applyFont(State.settings.active_font);
        UIController.updateBrandingHeader();
        if (typeof PosController !== "undefined") {
          PosController.renderCartActions(PosController.getActiveTableRecord());
        }
      }

      // 2. Sections
      const { data: secRow } = await supabaseClient.from("restaurant_sections").select("*").eq("id", 1).single();
      if (secRow && secRow.sections_data) {
        State.sections = (secRow.sections_data || []).filter(s => s.id !== "sec_main" && s.id !== "sec_ac");
        this.saveLocal("sections", State.sections);
      }

      // 3. Menu Tree
      const { data: menuRow } = await supabaseClient.from("restaurant_menu").select("*").eq("id", 1).single();
      if (menuRow && menuRow.menu_tree) {
        const demoCatIds = ["cat_starters", "cat_pizzas", "cat_beverages"];
        const isDemo = (menuRow.menu_tree || []).some(n => demoCatIds.includes(n.id));
        if (isDemo) {
          State.menuTree = [];
          this.saveLocal("menu_tree", []);
          supabaseClient.from("restaurant_menu").update({ menu_tree: [] }).eq("id", 1).catch(() => {});
        } else {
          State.menuTree = menuRow.menu_tree;
          this.saveLocal("menu_tree", State.menuTree);
        }
      }

      // 4. Combos
      const { data: comboRow } = await supabaseClient.from("restaurant_combos").select("*").eq("id", 1).single();
      if (comboRow && comboRow.combos_data) {
        const isDemo = (comboRow.combos_data || []).some(c => ["combo_1", "combo_2"].includes(c.id));
        if (isDemo) {
          State.combos = [];
          this.saveLocal("combos", []);
          supabaseClient.from("restaurant_combos").update({ combos_data: [] }).eq("id", 1).catch(() => {});
        } else {
          State.combos = comboRow.combos_data;
          this.saveLocal("combos", State.combos);
        }
      }

      // 5. Orders History & Soft-Deleted Voided Orders
      const { data: orderRows } = await supabaseClient.from("orders_history").select("*").order("created_at", { ascending: false });
      if (orderRows) {
        const cleanedRows = orderRows.filter(o => !["ord_1001", "ord_1002", "ord_1003", "ord_1004", "ord_1005"].includes(o.id));
        State.ordersHistory = cleanedRows.filter(o => !o.is_voided && o.status !== "voided");
        State.voidedOrders = cleanedRows.filter(o => o.is_voided === true || o.status === "voided");
        this.saveLocal("orders_history", State.ordersHistory);
        this.saveLocal("voided_orders", State.voidedOrders);
      }

      // 6. Kitchen Tickets (Active un-served tickets)
      try {
        const { data: ticketRows } = await supabaseClient.from("kitchen_tickets").select("*").neq("status", "served").order("created_at", { ascending: false });
        if (ticketRows && Array.isArray(ticketRows)) {
          State.kitchenTickets = ticketRows;
          this.saveLocal("kitchen_tickets", State.kitchenTickets);
        }
      } catch (ktErr) {
        console.warn("Supabase kitchen tickets sync notice:", ktErr.message);
      }

      // 6B. Background Retention Sweeper: Clean up legacy served or cancelled tickets older than 24 hours
      try {
        const cutoffTime = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        await supabaseClient
          .from("kitchen_tickets")
          .delete()
          .in("status", ["served", "cancelled"])
          .lt("created_at", cutoffTime);
      } catch (sweepErr) {
        console.warn("Kitchen tickets retention sweep notice:", sweepErr.message);
      }

      // 7. Active Tables (Live running floor tables)
      try {
        const { data: tableRows } = await supabaseClient.from("active_tables").select("*");
        if (tableRows && Array.isArray(tableRows)) {
          const map = {};
          tableRows.forEach(row => {
            if (row.status !== "vacant" && Array.isArray(row.cart_items) && row.cart_items.length > 0) {
              map[row.table_id] = {
                sectionId: row.section_id || "",
                tableName: row.table_name || row.table_id,
                capacity: row.capacity || 4,
                status: row.status || "occupied",
                orderType: row.order_type || "dine-in",
                items: row.cart_items || [],
                subtotal: parseFloat(row.subtotal) || 0,
                discountType: row.discount_type || "none",
                discountValue: parseFloat(row.discount_value) || 0,
                taxRate: row.tax_rate !== undefined ? parseFloat(row.tax_rate) : 0,
                grandTotal: parseFloat(row.grand_total) || 0,
                chefNotes: row.chef_notes || "",
                startedAt: row.started_at
              };
            }
          });
          State.activeTables = map;
          this.saveLocal("active_tables", State.activeTables);
        }
      } catch (atErr) {
        console.warn("Supabase active tables sync notice:", atErr.message);
      }

      // Reconcile table startedAt timestamps with unserved kitchen tickets only if table lacks startedAt
      (State.kitchenTickets || []).forEach(ticket => {
        if (ticket.status !== "served" && ticket.status !== "cancelled" && Array.isArray(ticket.items) && ticket.items.length > 0 && ticket.table_id && State.activeTables[ticket.table_id]) {
          const tbl = State.activeTables[ticket.table_id];
          if (Array.isArray(tbl.items) && tbl.items.length > 0 && !tbl.startedAt) {
            const counts = (typeof KitchenController !== "undefined" && KitchenController.getTicketActiveUnitsCount)
              ? KitchenController.getTicketActiveUnitsCount(ticket)
              : { totalActive: ticket.items.length };
            if (counts.totalActive > 0 && ticket.created_at && !isNaN(new Date(ticket.created_at).getTime())) {
              tbl.startedAt = ticket.created_at;
            }
          }
        }
      });

      // Re-render UI with synced data
      PosController.renderSectionTabs();
      PosController.renderTableGrid();
      if (typeof PosController !== "undefined") {
        PosController.updateReadyFoodBadge();
      }
      if (typeof KitchenController !== "undefined") {
        KitchenController.renderKds();
      }
      if (typeof EntriesController !== "undefined") {
        EntriesController.renderEntriesView();
      }
      AdminController.renderAll();
    } catch (err) {
      console.warn("Supabase initial sync notice:", err.message);
    }
  },

  async pushSettings() {
    this.saveLocal("settings", State.settings);
    RealtimeSyncController.broadcastLocal("restaurant_settings", { settings: State.settings });
    if (supabaseClient) {
      try {
        const payload = {
          id: 1,
          name: State.settings.name || "",
          phone: State.settings.phone || "",
          address: State.settings.address || "",
          admin_password: State.settings.admin_password || "1234",
          active_theme: State.settings.active_theme || "emerald-bistro",
          active_font: State.settings.active_font || "dm-sans",
          receipt_footer: State.settings.receipt_footer || "Thank You, Visit Again!",
          kot_workflow: State.settings.kot_workflow || "auto",
          updated_at: new Date().toISOString()
        };
        const { error } = await supabaseClient.from("restaurant_settings").upsert(payload, { onConflict: "id" });
        if (error) {
          console.warn("Supabase pushSettings error:", error.message || error);
        }
      } catch (e) {
        console.warn("Supabase pushSettings exception:", e);
      }
    }
  },

  async pushSections() {
    this.saveLocal("sections", State.sections);
    RealtimeSyncController.broadcastLocal("restaurant_sections", { sections: State.sections });
    if (supabaseClient) {
      try {
        await supabaseClient.from("restaurant_sections").upsert({ id: 1, sections_data: State.sections, updated_at: new Date().toISOString() });
      } catch (e) { console.warn("Supabase pushSections error:", e); }
    }
  },

  async pushMenuTree() {
    this.saveLocal("menu_tree", State.menuTree);
    RealtimeSyncController.broadcastLocal("restaurant_menu", { menuTree: State.menuTree });
    if (supabaseClient) {
      try {
        await supabaseClient.from("restaurant_menu").upsert({ id: 1, menu_tree: State.menuTree, updated_at: new Date().toISOString() });
      } catch (e) { console.warn("Supabase pushMenuTree error:", e); }
    }
  },

  async pushCombos() {
    this.saveLocal("combos", State.combos);
    RealtimeSyncController.broadcastLocal("restaurant_combos", { combos: State.combos });
    if (supabaseClient) {
      try {
        await supabaseClient.from("restaurant_combos").upsert({ id: 1, combos_data: State.combos, updated_at: new Date().toISOString() });
      } catch (e) { console.warn("Supabase pushCombos error:", e); }
    }
  },

  async pushActiveTables(tableIdToSync = null, tableIdToDelete = null, options = {}) {
    if (!tableIdToSync && !tableIdToDelete && State.activeTableId) {
      tableIdToSync = State.activeTableId;
    }
    this.saveLocal("active_tables", State.activeTables);
    RealtimeSyncController.broadcastLocal("active_tables", {
      tableIdToSync,
      tableIdToDelete,
      activeTables: State.activeTables
    });

    if (!supabaseClient) return;

    if (tableIdToDelete) {
      if (this._debounceTimers.tables[tableIdToDelete]) {
        clearTimeout(this._debounceTimers.tables[tableIdToDelete]);
        delete this._debounceTimers.tables[tableIdToDelete];
      }
      delete this._pendingNext.tables[tableIdToDelete];
      try {
        await supabaseClient.from("active_tables").delete().eq("table_id", tableIdToDelete);
      } catch (e) {
        console.warn("Supabase pushActiveTables delete error:", e);
      }
      return;
    }

    if (!tableIdToSync) {
      return this._executePushActiveTablesBulk();
    }

    this.markDirty("tables", tableIdToSync);

    const isImmediate = options.immediate === true;
    if (isImmediate) {
      if (this._debounceTimers.tables[tableIdToSync]) {
        clearTimeout(this._debounceTimers.tables[tableIdToSync]);
        delete this._debounceTimers.tables[tableIdToSync];
      }
      return this._dispatchPushActiveTable(tableIdToSync);
    }

    if (this._debounceTimers.tables[tableIdToSync]) {
      clearTimeout(this._debounceTimers.tables[tableIdToSync]);
    }

    this._debounceTimers.tables[tableIdToSync] = setTimeout(() => {
      delete this._debounceTimers.tables[tableIdToSync];
      this._dispatchPushActiveTable(tableIdToSync);
    }, options.delay || 300);
  },

  async _dispatchPushActiveTable(tableId) {
    if (!supabaseClient || !tableId) return;

    if (this._inFlight.tables[tableId]) {
      this._pendingNext.tables[tableId] = true;
      return;
    }

    this._inFlight.tables[tableId] = true;
    const currentRev = (this._meta.tables[tableId] && this._meta.tables[tableId].localRev) || 1;
    const pushTimestamp = Date.now();

    try {
      const t = State.activeTables[tableId];
      if (t && Array.isArray(t.items) && t.items.length > 0) {
        await supabaseClient.from("active_tables").upsert({
          table_id: tableId,
          section_id: t.sectionId || "",
          table_name: t.tableName || (State.activeTableObj ? State.activeTableObj.name : tableId),
          capacity: t.capacity || 4,
          status: t.status || "occupied",
          order_type: t.orderType || "dine-in",
          cart_items: t.items || [],
          subtotal: t.subtotal || 0,
          discount_type: t.discountType || "none",
          discount_value: t.discountValue || 0,
          tax_rate: t.taxRate !== undefined ? t.taxRate : 0,
          grand_total: t.grandTotal || 0,
          chef_notes: t.chefNotes || "",
          started_at: t.startedAt || new Date().toISOString(),
          updated_at: new Date().toISOString()
        }, { onConflict: "table_id" });
      } else {
        await supabaseClient.from("active_tables").delete().eq("table_id", tableId);
      }
      this.markPushed("tables", tableId, currentRev, pushTimestamp);
    } catch (e) {
      console.warn("Supabase pushActiveTables error:", e);
    } finally {
      delete this._inFlight.tables[tableId];
      if (this._pendingNext.tables[tableId]) {
        delete this._pendingNext.tables[tableId];
        this._dispatchPushActiveTable(tableId);
      }
    }
  },

  async _executePushActiveTablesBulk() {
    if (!supabaseClient) return;
    try {
      const rows = Object.entries(State.activeTables || {})
        .filter(([_, t]) => Array.isArray(t.items) && t.items.length > 0)
        .map(([tId, t]) => ({
          table_id: tId,
          section_id: t.sectionId || "",
          table_name: t.tableName || tId,
          capacity: t.capacity || 4,
          status: t.status || "occupied",
          order_type: t.orderType || "dine-in",
          cart_items: t.items || [],
          subtotal: t.subtotal || 0,
          discount_type: t.discountType || "none",
          discount_value: t.discountValue || 0,
          tax_rate: t.taxRate !== undefined ? t.taxRate : 0,
          grand_total: t.grandTotal || 0,
          chef_notes: t.chefNotes || "",
          started_at: t.startedAt || new Date().toISOString(),
          updated_at: new Date().toISOString()
        }));
      if (rows.length > 0) {
        await supabaseClient.from("active_tables").upsert(rows, { onConflict: "table_id" });
      }
    } catch (e) {
      console.warn("Supabase pushActiveTables bulk error:", e);
    }
  },

  async pushKitchenTickets(ticketToSync = null, ticketIdToDelete = null, options = {}) {
    this.saveLocal("kitchen_tickets", State.kitchenTickets);
    RealtimeSyncController.broadcastLocal("kitchen_tickets", {
      tickets: State.kitchenTickets,
      ticket: ticketToSync,
      ticketIdToDelete
    });

    if (!supabaseClient) return;

    if (ticketIdToDelete) {
      if (this._debounceTimers.tickets[ticketIdToDelete]) {
        clearTimeout(this._debounceTimers.tickets[ticketIdToDelete]);
        delete this._debounceTimers.tickets[ticketIdToDelete];
      }
      delete this._pendingNext.tickets[ticketIdToDelete];
      try {
        await supabaseClient.from("kitchen_tickets").delete().eq("id", ticketIdToDelete);
      } catch (e) {
        console.warn("Supabase pushKitchenTickets delete error:", e);
      }
      return;
    }

    const ticketId = ticketToSync ? ticketToSync.id : "all";
    this.markDirty("tickets", ticketId);

    const isImmediate = options.immediate === true;
    if (isImmediate) {
      if (this._debounceTimers.tickets[ticketId]) {
        clearTimeout(this._debounceTimers.tickets[ticketId]);
        delete this._debounceTimers.tickets[ticketId];
      }
      return this._dispatchPushKitchenTickets(ticketToSync);
    }

    if (this._debounceTimers.tickets[ticketId]) {
      clearTimeout(this._debounceTimers.tickets[ticketId]);
    }

    this._debounceTimers.tickets[ticketId] = setTimeout(() => {
      delete this._debounceTimers.tickets[ticketId];
      this._dispatchPushKitchenTickets(ticketToSync);
    }, options.delay || 300);
  },

  async _dispatchPushKitchenTickets(ticketToSync) {
    if (!supabaseClient) return;
    const ticketId = ticketToSync ? ticketToSync.id : "all";

    if (this._inFlight.tickets[ticketId]) {
      this._pendingNext.tickets[ticketId] = true;
      return;
    }

    this._inFlight.tickets[ticketId] = true;
    const currentRev = (this._meta.tickets[ticketId] && this._meta.tickets[ticketId].localRev) || 1;
    const pushTimestamp = Date.now();

    try {
      const activeTickets = (State.kitchenTickets || []).map(t => ({
        id: t.id,
        ticket_number: t.ticket_number || t.id,
        order_id: t.order_id || null,
        table_id: t.table_id || t.tableId,
        table_name: t.table_name || t.tableName || "Quick Order",
        order_type: t.order_type || t.orderType || "dine-in",
        customer_phone: t.customer_phone || "Guest",
        items: t.items || [],
        chef_notes: t.chef_notes || t.chefNotes || null,
        status: t.status || "queued",
        created_at: t.created_at || t.createdAt || new Date().toISOString(),
        updated_at: new Date().toISOString()
      }));

      if (ticketToSync) {
        const match = activeTickets.find(t => t.id === ticketToSync.id);
        if (match) {
          await supabaseClient.from("kitchen_tickets").upsert(match, { onConflict: "id" });
        }
      } else if (activeTickets.length > 0) {
        await supabaseClient.from("kitchen_tickets").upsert(activeTickets, { onConflict: "id" });
      }
      this.markPushed("tickets", ticketId, currentRev, pushTimestamp);
    } catch (e) {
      console.warn("Supabase pushKitchenTickets error:", e);
    } finally {
      delete this._inFlight.tickets[ticketId];
      if (this._pendingNext.tickets[ticketId]) {
        delete this._pendingNext.tickets[ticketId];
        this._dispatchPushKitchenTickets(ticketToSync);
      }
    }
  },

  async pushOrderArchive(orderData) {
    const existingIndex = State.ordersHistory.findIndex(o => String(o.id) === String(orderData.id));
    if (existingIndex >= 0) {
      State.ordersHistory[existingIndex] = orderData;
    } else {
      State.ordersHistory.unshift(orderData);
    }
    this.saveLocal("orders_history", State.ordersHistory);
    RealtimeSyncController.broadcastLocal("orders_history", {
      order: orderData,
      orders: State.ordersHistory
    });

    if (supabaseClient) {
      try {
        await supabaseClient.from("orders_history").upsert(orderData, { onConflict: "id" });
      } catch (e) { console.warn("Supabase pushOrderArchive error:", e); }
    }
    if (typeof EntriesController !== "undefined") {
      EntriesController.renderEntriesView();
    }
    if (typeof DashboardController !== "undefined" && State.activeTab === "dashboard") {
      DashboardController.renderDashboard();
    }
  },

  async voidOrderArchive(orderId, voidMetadata = {}) {
    if (!orderId) return;

    // 1. Locate existing order in ordersHistory or voidedOrders
    let targetOrder = State.ordersHistory.find(o => String(o.id) === String(orderId));
    if (!targetOrder) {
      targetOrder = State.voidedOrders.find(o => String(o.id) === String(orderId));
    }
    if (!targetOrder) return;

    // 2. Build the soft-deleted void record with full audit metadata
    const reason = (voidMetadata && voidMetadata.reason) || "Billing Entry Error";
    const notes = (voidMetadata && voidMetadata.notes) || "";
    const voidedAt = (voidMetadata && voidMetadata.voidedAt) || new Date().toISOString();
    const voidedBy = (voidMetadata && voidMetadata.voidedBy) || "Admin / Manager";

    const voidRecord = {
      ...targetOrder,
      status: "voided",
      is_voided: true,
      void_reason: reason,
      void_notes: notes,
      voided_at: voidedAt,
      voided_by: voidedBy
    };

    // 3. Update in-memory collections
    State.ordersHistory = State.ordersHistory.filter(o => String(o.id) !== String(orderId));
    if (State.lastFinalizedOrder && String(State.lastFinalizedOrder.id) === String(orderId)) {
      State.lastFinalizedOrder = voidRecord;
    }
    State.voidedOrders = State.voidedOrders.filter(o => String(o.id) !== String(orderId));
    State.voidedOrders.unshift(voidRecord);

    // 4. Persist to localStorage
    this.saveLocal("orders_history", State.ordersHistory);
    this.saveLocal("voided_orders", State.voidedOrders);

    // 5. Broadcast to sibling tabs via BroadcastChannel
    RealtimeSyncController.broadcastLocal("orders_history", {
      voidedOrder: voidRecord,
      orders: State.ordersHistory,
      voidedOrders: State.voidedOrders
    });

    // 6. Soft-delete in Supabase (UPSERT / UPDATE - Never hard DELETE)
    if (supabaseClient) {
      try {
        await supabaseClient.from("orders_history").upsert(voidRecord, { onConflict: "id" });
      } catch (e) {
        console.warn("Supabase voidOrderArchive soft-delete error:", e);
      }
    }

    // 7. Refresh UI views
    if (typeof EntriesController !== "undefined") {
      EntriesController.renderEntriesView();
    }
    if (typeof DashboardController !== "undefined") {
      DashboardController.renderDashboard();
    }
    return voidRecord;
  },

  async restoreVoidedOrder(orderId) {
    if (!orderId) return;
    const voidOrder = State.voidedOrders.find(o => String(o.id) === String(orderId));
    if (!voidOrder) return;

    // 1. Move from voidedOrders to ordersHistory
    State.voidedOrders = State.voidedOrders.filter(o => String(o.id) !== String(orderId));
    const restored = { ...voidOrder };
    restored.status = "settled";
    restored.is_voided = false;
    delete restored.void_reason;
    delete restored.void_notes;
    delete restored.voided_at;
    delete restored.voided_by;

    State.ordersHistory.unshift(restored);
    if (State.lastFinalizedOrder && String(State.lastFinalizedOrder.id) === String(orderId)) {
      State.lastFinalizedOrder = restored;
    }

    // 2. Persist to localStorage
    this.saveLocal("orders_history", State.ordersHistory);
    this.saveLocal("voided_orders", State.voidedOrders);

    // 3. Broadcast to sibling tabs
    RealtimeSyncController.broadcastLocal("orders_history", {
      restoredOrder: restored,
      orders: State.ordersHistory,
      voidedOrders: State.voidedOrders
    });

    // 4. Update Supabase with restored record
    if (supabaseClient) {
      try {
        await supabaseClient.from("orders_history").upsert(restored, { onConflict: "id" });
      } catch (e) {
        console.warn("Supabase restoreVoidedOrder upsert error:", e);
      }
    }

    // 5. Refresh UI views
    if (typeof EntriesController !== "undefined") {
      EntriesController.renderEntriesView();
    }
    if (typeof DashboardController !== "undefined") {
      DashboardController.renderDashboard();
    }
    return restored;
  },

  async deleteOrderArchive(orderId, voidMetadata = {}) {
    return this.voidOrderArchive(orderId, voidMetadata);
  }
};
if (typeof window !== "undefined") {
  window.StorageController = StorageController;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = StorageController;
}
