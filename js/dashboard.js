// ==========================================================================
// Restaurant POS & Operations Engine - Executive Analytics & Dashboard
// Complete Vanilla JS Implementation with Pure SVG Visualizations
// Strict adherence to DESIGN.md (Awesomic Editorial Zinc & Confetti-Orange)
// ==========================================================================

const DashboardController = {
  // State
  activePeriod: "today", // 'today', '7d', '30d', 'all'
  heatmapMetric: "entries", // 'entries', 'amount', 'cash', 'upi', 'card'
  peakMapMetric: "entries", // 'entries', 'amount'
  todayHeroMetric: "amount", // 'amount' (₹) vs 'count' (#)
  bestSellerDate: null, // YYYY-MM-DD, defaults to today
  cachedOrders: [],

  // Date helper formatting
  formatCurrency(num) {
    const val = Number(num) || 0;
    return "₹" + val.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  formatCurrencyCompact(num) {
    const val = Number(num) || 0;
    if (val >= 10000000) return "₹" + (val / 10000000).toFixed(1) + "Cr";
    if (val >= 100000) return "₹" + (val / 100000).toFixed(1) + "L";
    if (val >= 1000) return "₹" + (val / 1000).toFixed(1) + "k";
    return "₹" + Math.round(val);
  },

  formatDateIso(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  },

  getTodayIso() {
    return this.formatDateIso(new Date());
  },

  getThemeAccentRgb() {
    if (typeof window === "undefined" || !document.body) return "255, 90, 0";
    const style = getComputedStyle(document.body);
    const rgbVal = style.getPropertyValue("--theme-accent-rgb").trim();
    if (rgbVal) return rgbVal;

    const accent = style.getPropertyValue("--brand-accent").trim();
    if (accent.startsWith("#")) {
      const hex = accent.replace("#", "");
      if (hex.length === 6) {
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        return `${r}, ${g}, ${b}`;
      }
    }
    return "255, 90, 0";
  },

  init() {
    this.bestSellerDate = this.getTodayIso();
    this.bindEvents();
    if (!State.isDashboardUnlocked) {
      this.lockGate();
    }
  },

  bindEvents() {
    // 0. Security Gate Login
    const loginForm = document.getElementById("dashLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const pwdInput = document.getElementById("dashGatePassword");
        const errorBadge = document.getElementById("dashGateErrorBadge");
        const entered = (pwdInput.value || "").trim();

        if (entered === (State.settings.admin_password || "1234")) {
          State.isDashboardUnlocked = true;
          if (errorBadge) errorBadge.style.display = "none";
          this.unlockGate();
        } else {
          if (errorBadge) {
            errorBadge.style.display = "block";
            errorBadge.textContent = "Incorrect password. (Default is 1234)";
          }
        }
      });
    }

    // Toggle password eye
    const btnEye = document.getElementById("btnToggleDashGatePassword");
    if (btnEye) {
      btnEye.addEventListener("click", () => {
        const inp = document.getElementById("dashGatePassword");
        if (inp) {
          inp.type = inp.type === "password" ? "text" : "password";
        }
      });
    }

    // Lock Dashboard Button
    const btnLock = document.getElementById("btnLockDashboard");
    if (btnLock) {
      btnLock.addEventListener("click", () => this.lockGate());
    }

    // 1. Time Horizon Filter Buttons
    document.querySelectorAll(".dash-period-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const period = btn.dataset.period;
        if (period === this.activePeriod) return;
        this.setPeriod(period);
      });
    });

    // 2. Monthly Heatmap Metric Toggles
    document.querySelectorAll(".heatmap-metric-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".heatmap-metric-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.heatmapMetric = btn.dataset.metric || "entries";
        this.renderMonthlyHeatmap();
      });
    });

    // 3. Peak Hours Map Metric Toggles
    document.querySelectorAll(".peakmap-metric-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".peakmap-metric-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.peakMapMetric = btn.dataset.metric || "entries";
        this.renderPeakHoursMap();
      });
    });

    // 4. Today Hero Metric Toggle (# vs ₹)
    const btnHeroToggle = document.getElementById("btnToggleHeroMetric");
    if (btnHeroToggle) {
      btnHeroToggle.addEventListener("click", () => {
        this.todayHeroMetric = this.todayHeroMetric === "amount" ? "count" : "amount";
        this.renderTodayHeroWidget();
      });
    }

    // 5. Best Sellers Single-Day Date Picker
    const datePicker = document.getElementById("dashBestSellerDatePicker");
    if (datePicker) {
      datePicker.value = this.bestSellerDate;
      datePicker.addEventListener("change", (e) => {
        this.bestSellerDate = e.target.value || this.getTodayIso();
        this.renderBestSellers();
      });
    }

    // 6. View All Best Sellers Modal Button
    const btnViewAllBestSellers = document.getElementById("btnViewAllBestSellers");
    if (btnViewAllBestSellers) {
      btnViewAllBestSellers.addEventListener("click", () => {
        this.openBestSellersModal();
      });
    }
  },

  setPeriod(period) {
    this.activePeriod = period;
    document.querySelectorAll(".dash-period-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.period === period);
    });

    // Show Whimsical Animated Pizza Loader briefly
    this.showPizzaLoader();
    setTimeout(() => {
      this.renderDashboard();
      this.hidePizzaLoader();
    }, 280);
  },

  showPizzaLoader() {
    const loader = document.getElementById("dashboardPizzaLoader");
    if (loader) loader.classList.add("active");
  },

  hidePizzaLoader() {
    const loader = document.getElementById("dashboardPizzaLoader");
    if (loader) loader.classList.remove("active");
  },

  getRawOrders() {
    return (State.ordersHistory || []).filter(o => !o.is_voided && o.status !== "voided");
  },

  // --------------------------------------------------------------------------
  // Data Filtering & Time Horizons
  // --------------------------------------------------------------------------
  getTimeBounds(period) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    if (period === "today") {
      const priorStart = new Date(todayStart.getTime() - 86400000);
      const priorEnd = new Date(todayEnd.getTime() - 86400000);
      return {
        curStart: todayStart,
        curEnd: todayEnd,
        priorStart,
        priorEnd,
        label: "vs Yesterday"
      };
    } else if (period === "7d") {
      const curStart = new Date(todayStart.getTime() - 6 * 86400000);
      const priorStart = new Date(curStart.getTime() - 7 * 86400000);
      const priorEnd = new Date(curStart.getTime() - 1);
      return {
        curStart,
        curEnd: todayEnd,
        priorStart,
        priorEnd,
        label: "vs Prior 7 Days"
      };
    } else if (period === "30d") {
      const curStart = new Date(todayStart.getTime() - 29 * 86400000);
      const priorStart = new Date(curStart.getTime() - 30 * 86400000);
      const priorEnd = new Date(curStart.getTime() - 1);
      return {
        curStart,
        curEnd: todayEnd,
        priorStart,
        priorEnd,
        label: "vs Prior 30 Days"
      };
    } else {
      // all
      return {
        curStart: new Date(0),
        curEnd: new Date(8640000000000000),
        priorStart: null,
        priorEnd: null,
        label: "All-Time"
      };
    }
  },

  filterOrders(orders, start, end) {
    if (!orders || !Array.isArray(orders)) return [];
    return orders.filter(o => {
      const t = new Date(o.created_at).getTime();
      return t >= start.getTime() && t <= end.getTime();
    });
  },

  unlockGate() {
    State.isDashboardUnlocked = true;
    const gate = document.getElementById("dashSecurityGate");
    const workspace = document.getElementById("dashWorkspace");
    if (gate) gate.style.display = "none";
    if (workspace) workspace.style.display = "block";
    this.renderDashboard();
  },

  lockGate() {
    State.isDashboardUnlocked = false;
    const gate = document.getElementById("dashSecurityGate");
    const workspace = document.getElementById("dashWorkspace");
    const pwdInput = document.getElementById("dashGatePassword");
    const errorBadge = document.getElementById("dashGateErrorBadge");
    if (gate) gate.style.display = "flex";
    if (workspace) workspace.style.display = "none";
    if (pwdInput) pwdInput.value = "";
    if (errorBadge) errorBadge.style.display = "none";
  },

  // --------------------------------------------------------------------------
  // Core Render Entrypoint
  // --------------------------------------------------------------------------
  renderDashboard() {
    if (!State.isDashboardUnlocked) return;
    const orders = this.getRawOrders();
    const bounds = this.getTimeBounds(this.activePeriod);
    const curOrders = this.filterOrders(orders, bounds.curStart, bounds.curEnd);
    const priorOrders = bounds.priorStart ? this.filterOrders(orders, bounds.priorStart, bounds.priorEnd) : [];

    // 1. Update Date Badge
    const dateBadge = document.getElementById("dashHeaderDateBadge");
    if (dateBadge) {
      const opt = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
      dateBadge.textContent = new Date().toLocaleDateString("en-IN", opt);
    }

    // 2. Render Executive KPI Strip
    this.renderKpiStrip(curOrders, priorOrders, bounds);

    // 3. Render Visualizations
    this.renderRevenueTrend(curOrders, bounds);
    this.renderPaymentBreakdown(curOrders);
    this.renderBestSellers(orders);
    this.renderMonthlyHeatmap(orders);
    this.renderPeakHoursMap(orders);
    this.renderTbvHistogram(orders);

    // 4. Render Sidebar Intelligence
    this.renderTodayHeroWidget();
    this.renderPaymentDonut(curOrders);
    this.renderCustomerTierDonut(orders);
    this.renderTopCustomers(orders);

    // 5. Render Live Activity Stream
    this.renderRecentActivity(orders);
  },

  // --------------------------------------------------------------------------
  // 1. Executive KPI Strip
  // --------------------------------------------------------------------------
  renderKpiStrip(curOrders, priorOrders, bounds) {
    // A. Gross Revenue
    const curRevenue = curOrders.reduce((sum, o) => sum + (Number(o.grand_total) || 0), 0);
    const priorRevenue = priorOrders.reduce((sum, o) => sum + (Number(o.grand_total) || 0), 0);
    const revDelta = priorRevenue > 0 ? ((curRevenue - priorRevenue) / priorRevenue) * 100 : (curRevenue > 0 ? 100 : 0);

    const elRevVal = document.getElementById("kpiRevenueValue");
    const elRevTrend = document.getElementById("kpiRevenueTrend");
    if (elRevVal) elRevVal.textContent = this.formatCurrency(curRevenue);
    if (elRevTrend) this.renderTrendPill(elRevTrend, revDelta, bounds.label);

    // B. Total Orders
    const curOrdersCount = curOrders.length;
    const priorOrdersCount = priorOrders.length;
    const ordersDelta = priorOrdersCount > 0 ? ((curOrdersCount - priorOrdersCount) / priorOrdersCount) * 100 : (curOrdersCount > 0 ? 100 : 0);

    const elOrdVal = document.getElementById("kpiOrdersValue");
    const elOrdTrend = document.getElementById("kpiOrdersTrend");
    if (elOrdVal) elOrdVal.textContent = curOrdersCount.toLocaleString();
    if (elOrdTrend) this.renderTrendPill(elOrdTrend, ordersDelta, bounds.label);

    // C. Average Order Value (AOV)
    const curAov = curOrdersCount > 0 ? curRevenue / curOrdersCount : 0;
    const priorAov = priorOrdersCount > 0 ? priorRevenue / priorOrdersCount : 0;
    const aovDelta = priorAov > 0 ? ((curAov - priorAov) / priorAov) * 100 : (curAov > 0 ? 100 : 0);

    const elAovVal = document.getElementById("kpiAovValue");
    const elAovTrend = document.getElementById("kpiAovTrend");
    if (elAovVal) elAovVal.textContent = this.formatCurrency(curAov);
    if (elAovTrend) this.renderTrendPill(elAovTrend, aovDelta, bounds.label);

    // D. Repeat Customer Rate (%)
    const repeatMetrics = this.calculateRepeatRate(curOrders);
    const priorRepeatMetrics = this.calculateRepeatRate(priorOrders);
    const repeatDelta = priorRepeatMetrics.rate > 0 
      ? repeatMetrics.rate - priorRepeatMetrics.rate 
      : (repeatMetrics.rate > 0 ? repeatMetrics.rate : 0);

    const elRepeatVal = document.getElementById("kpiRepeatValue");
    const elRepeatTrend = document.getElementById("kpiRepeatTrend");
    if (elRepeatVal) elRepeatVal.textContent = repeatMetrics.rate.toFixed(1) + "%";
    if (elRepeatTrend) this.renderTrendPill(elRepeatTrend, repeatDelta, bounds.label, "% pt");

    // E. Peak Hour of the Day
    const peakHourInfo = this.calculatePeakHour(curOrders);
    const elPeakVal = document.getElementById("kpiPeakValue");
    const elPeakSub = document.getElementById("kpiPeakSub");
    if (elPeakVal) elPeakVal.textContent = peakHourInfo.label;
    if (elPeakSub) elPeakSub.textContent = peakHourInfo.subtitle;
  },

  renderTrendPill(container, delta, periodLabel, unit = "%") {
    if (!container) return;
    if (this.activePeriod === "all" || isNaN(delta)) {
      container.innerHTML = `<span class="trend-pill trend-neutral">${periodLabel || 'All-Time'}</span>`;
      return;
    }
    const isUp = delta >= 0;
    const sign = isUp ? "+" : "";
    const cls = isUp ? "trend-up" : "trend-down";
    const arrow = isUp ? "▲" : "▼";
    const formatted = `${sign}${delta.toFixed(1)}${unit}`;
    container.innerHTML = `
      <span class="trend-pill ${cls}">
        <span class="trend-arrow">${arrow}</span>
        <span class="trend-delta">${formatted}</span>
      </span>
      <span class="trend-label">${periodLabel}</span>
    `;
  },

  calculateRepeatRate(orders) {
    if (!orders || orders.length === 0) return { rate: 0, unique: 0, repeats: 0 };
    const counts = {};
    orders.forEach(o => {
      const phone = (o.customer_phone || "").trim();
      if (!phone || phone.toLowerCase() === "guest") return;
      counts[phone] = (counts[phone] || 0) + 1;
    });
    const uniqueKeys = Object.keys(counts);
    if (uniqueKeys.length === 0) return { rate: 0, unique: 0, repeats: 0 };
    let repeats = 0;
    uniqueKeys.forEach(k => {
      if (counts[k] > 1) repeats++;
    });
    const rate = (repeats / uniqueKeys.length) * 100;
    return { rate, unique: uniqueKeys.length, repeats };
  },

  calculatePeakHour(orders) {
    if (!orders || orders.length === 0) {
      return { hour: -1, label: "—", subtitle: "No order traffic yet" };
    }
    const hours = new Array(24).fill(0);
    orders.forEach(o => {
      const d = new Date(o.created_at);
      if (!isNaN(d.getTime())) {
        hours[d.getHours()]++;
      }
    });
    let maxHour = 0;
    let maxOrders = 0;
    hours.forEach((cnt, h) => {
      if (cnt > maxOrders) {
        maxOrders = cnt;
        maxHour = h;
      }
    });

    if (maxOrders === 0) {
      return { hour: -1, label: "—", subtitle: "No orders in period" };
    }

    const start12 = (maxHour % 12 === 0 ? 12 : maxHour % 12) + (maxHour < 12 ? " AM" : " PM");
    const nextH = (maxHour + 1) % 24;
    const end12 = (nextH % 12 === 0 ? 12 : nextH % 12) + (nextH < 12 ? " AM" : " PM");
    return {
      hour: maxHour,
      label: `${start12} – ${end12}`,
      subtitle: `${maxOrders} orders peak volume`
    };
  },

  // --------------------------------------------------------------------------
  // 2. C1: Revenue Trend (Smooth Bezier SVG Line/Area Chart)
  // --------------------------------------------------------------------------
  renderRevenueTrend(orders, bounds) {
    const container = document.getElementById("chartRevenueTrendContainer");
    if (!container) return;

    // Group orders into timeline bins based on activePeriod
    let bins = [];
    const now = new Date();

    if (this.activePeriod === "today") {
      // 24 hourly bins (00:00 to 23:00)
      for (let h = 0; h < 24; h++) {
        const label = (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? "a" : "p");
        bins.push({ key: h, label, rev: 0, orders: 0, dateStr: `Today, ${label}` });
      }
      orders.forEach(o => {
        const d = new Date(o.created_at);
        if (!isNaN(d.getTime())) {
          const h = d.getHours();
          bins[h].rev += Number(o.grand_total) || 0;
          bins[h].orders++;
        }
      });
    } else if (this.activePeriod === "7d") {
      // 7 daily bins
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const iso = this.formatDateIso(d);
        const label = d.toLocaleDateString("en-IN", { weekday: "short" });
        bins.push({ key: iso, label, rev: 0, orders: 0, dateStr: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
      }
      orders.forEach(o => {
        const iso = this.formatDateIso(new Date(o.created_at));
        const match = bins.find(b => b.key === iso);
        if (match) {
          match.rev += Number(o.grand_total) || 0;
          match.orders++;
        }
      });
    } else if (this.activePeriod === "30d") {
      // 30 daily bins
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const iso = this.formatDateIso(d);
        const label = (i % 5 === 0 || i === 0) ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
        bins.push({ key: iso, label, rev: 0, orders: 0, dateStr: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
      }
      orders.forEach(o => {
        const iso = this.formatDateIso(new Date(o.created_at));
        const match = bins.find(b => b.key === iso);
        if (match) {
          match.rev += Number(o.grand_total) || 0;
          match.orders++;
        }
      });
    } else {
      // All time: group by last 12 months or by weeks
      const monthlyMap = {};
      orders.forEach(o => {
        const d = new Date(o.created_at);
        if (!isNaN(d.getTime())) {
          const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
          if (!monthlyMap[mKey]) {
            monthlyMap[mKey] = {
              rev: 0,
              orders: 0,
              label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
              dateStr: d.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
            };
          }
          monthlyMap[mKey].rev += Number(o.grand_total) || 0;
          monthlyMap[mKey].orders++;
        }
      });
      const sortedKeys = Object.keys(monthlyMap).sort();
      if (sortedKeys.length === 0) {
        bins = [{ key: "now", label: "No Data", rev: 0, orders: 0, dateStr: "No orders" }];
      } else {
        bins = sortedKeys.map(k => ({
          key: k,
          label: monthlyMap[k].label,
          rev: monthlyMap[k].rev,
          orders: monthlyMap[k].orders,
          dateStr: monthlyMap[k].dateStr
        }));
      }
    }

    // Build Pure SVG Area & Curve
    const width = 800;
    const height = 240;
    const padL = 60;
    const padR = 24;
    const padT = 20;
    const padB = 40;
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;

    const maxVal = Math.max(...bins.map(b => b.rev), 100);
    // Ceiling round for clean Y-axis ticks
    const tickMax = Math.ceil(maxVal * 1.15);

    const points = bins.map((b, idx) => {
      const x = padL + (idx / Math.max(bins.length - 1, 1)) * chartW;
      const y = padT + chartH - (b.rev / tickMax) * chartH;
      return { x, y, bin: b };
    });

    // Build Bezier Smooth Path
    let pathD = "";
    if (points.length === 1) {
      pathD = `M ${points[0].x} ${points[0].y} L ${padL + chartW} ${points[0].y}`;
    } else {
      pathD = `M ${points[0].x} ${points[0].y}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const mx = (p0.x + p1.x) / 2;
        pathD += ` C ${mx} ${p0.y}, ${mx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
    }

    const areaD = `${pathD} L ${points[points.length - 1].x} ${padT + chartH} L ${points[0].x} ${padT + chartH} Z`;

    // Y Axis Ticks (3 ticks: 0, 50%, 100%)
    const yTicks = [0, tickMax * 0.5, tickMax];
    let yTicksHtml = "";
    yTicks.forEach(val => {
      const y = padT + chartH - (val / tickMax) * chartH;
      yTicksHtml += `
        <line x1="${padL}" y1="${y}" x2="${padL + chartW}" y2="${y}" stroke="var(--border-color)" stroke-dasharray="3 3" opacity="0.6" />
        <text x="${padL - 10}" y="${y + 4}" font-size="11" text-anchor="end" fill="var(--text-muted)">${this.formatCurrencyCompact(val)}</text>
      `;
    });

    // X Axis Labels
    let xLabelsHtml = "";
    const step = Math.max(1, Math.floor(bins.length / 7));
    points.forEach((p, idx) => {
      if (idx % step === 0 || idx === points.length - 1) {
        xLabelsHtml += `
          <text x="${p.x}" y="${padT + chartH + 20}" font-size="11" text-anchor="middle" fill="var(--text-muted)">${p.bin.label}</text>
        `;
      }
    });

    // Data Dots
    let dotsHtml = "";
    points.forEach((p, idx) => {
      dotsHtml += `
        <circle class="trend-data-dot" cx="${p.x}" cy="${p.y}" r="4" data-index="${idx}" fill="var(--brand-accent)" stroke="var(--surface-card)" stroke-width="2" />
      `;
    });

    const svgHtml = `
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" class="revenue-trend-svg" id="revenueTrendSvg">
        <defs>
          <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--brand-accent)" stop-opacity="0.32" />
            <stop offset="85%" stop-color="var(--brand-accent)" stop-opacity="0.03" />
            <stop offset="100%" stop-color="var(--brand-accent)" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        ${yTicksHtml}
        <path d="${areaD}" fill="url(#revAreaGrad)" />
        <path d="${pathD}" fill="none" stroke="var(--brand-accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        ${xLabelsHtml}
        ${dotsHtml}
        <line id="trendCursorLine" x1="0" y1="${padT}" x2="0" y2="${padT + chartH}" stroke="var(--border-color)" stroke-width="1.5" stroke-dasharray="2 2" opacity="0" pointer-events="none" />
      </svg>
      <div id="trendChartTooltip" class="chart-floating-tooltip" style="display: none;"></div>
    `;

    container.innerHTML = svgHtml;
    this.bindTrendChartInteractivity(points, width, height);
  },

  bindTrendChartInteractivity(points, width, height) {
    const svg = document.getElementById("revenueTrendSvg");
    const tooltip = document.getElementById("trendChartTooltip");
    const cursor = document.getElementById("trendCursorLine");
    if (!svg || !tooltip) return;

    svg.addEventListener("mousemove", (e) => {
      const rect = svg.getBoundingClientRect();
      const scaleX = width / rect.width;
      const mouseX = (e.clientX - rect.left) * scaleX;

      // Find closest point
      let closest = points[0];
      let minDiff = Infinity;
      points.forEach(p => {
        const diff = Math.abs(p.x - mouseX);
        if (diff < minDiff) {
          minDiff = diff;
          closest = p;
        }
      });

      if (!closest) return;

      if (cursor) {
        cursor.setAttribute("x1", closest.x);
        cursor.setAttribute("x2", closest.x);
        cursor.setAttribute("opacity", "0.75");
      }

      const clientX = (closest.x / width) * rect.width;
      const clientY = (closest.y / height) * rect.height;

      tooltip.innerHTML = `
        <div class="tooltip-title">${closest.bin.dateStr}</div>
        <div class="tooltip-row"><strong>${this.formatCurrency(closest.bin.rev)}</strong></div>
        <div class="tooltip-sub">${closest.bin.orders} orders finalized</div>
      `;
      tooltip.style.display = "block";
      tooltip.style.left = `${clientX}px`;
      tooltip.style.top = `${Math.max(clientY - 60, 10)}px`;
    });

    svg.addEventListener("mouseleave", () => {
      if (tooltip) tooltip.style.display = "none";
      if (cursor) cursor.setAttribute("opacity", "0");
    });
  },

  // --------------------------------------------------------------------------
  // 3. C2: Payment Breakdown (Horizontal Bar Chart)
  // --------------------------------------------------------------------------
  renderPaymentBreakdown(orders) {
    const container = document.getElementById("chartPaymentBreakdownContainer");
    if (!container) return;

    let cash = 0, upi = 0, card = 0, split = 0;
    let cashCount = 0, upiCount = 0, cardCount = 0, splitCount = 0;

    orders.forEach(o => {
      const mode = (o.payment_mode || "cash").toLowerCase();
      const tot = Number(o.grand_total) || 0;
      if (mode === "cash") {
        cash += tot;
        cashCount++;
      } else if (mode === "upi") {
        upi += tot;
        upiCount++;
      } else if (mode === "card") {
        card += tot;
        cardCount++;
      } else if (mode === "split") {
        split += tot;
        splitCount++;
      }
    });

    const totalRevenue = cash + upi + card + split;
    const totalCount = orders.length;

    const channels = [
      { key: "upi", label: "UPI Transfer", amt: upi, count: upiCount, color: "var(--brand-accent)", icon: "⚡" },
      { key: "cash", label: "Cash In Hand", amt: cash, count: cashCount, color: "var(--brand-primary)", icon: "💵" },
      { key: "card", label: "Debit/Credit Card", amt: card, count: cardCount, color: "var(--text-muted)", icon: "💳" },
      { key: "split", label: "Split Payment", amt: split, count: splitCount, color: "var(--text-dim)", icon: "✂️" }
    ];

    let barsHtml = "";
    channels.forEach(ch => {
      const pctAmt = totalRevenue > 0 ? ((ch.amt / totalRevenue) * 100).toFixed(1) : 0;
      const pctCount = totalCount > 0 ? ((ch.count / totalCount) * 100).toFixed(0) : 0;
      barsHtml += `
        <div class="payment-bar-row">
          <div class="payment-bar-meta">
            <span class="payment-label">
              <span class="payment-icon">${ch.icon}</span> ${ch.label}
            </span>
            <span class="payment-values">
              <strong>${this.formatCurrency(ch.amt)}</strong>
              <span class="payment-sub">(${pctAmt}%) · ${ch.count} txns</span>
            </span>
          </div>
          <div class="payment-progress-track">
            <div class="payment-progress-fill" style="width: ${pctAmt}%; background: ${ch.color};"></div>
          </div>
        </div>
      `;
    });

    container.innerHTML = barsHtml;
  },

  // --------------------------------------------------------------------------
  // 4. C3: Best Sellers Dual Cards (Today w/ Date Picker & All-Time)
  // --------------------------------------------------------------------------
  renderBestSellers(allOrders) {
    const todayTargetIso = this.bestSellerDate || this.getTodayIso();
    const todayOrders = allOrders.filter(o => this.formatDateIso(new Date(o.created_at)) === todayTargetIso);

    // Left card: Selected day
    const leftContainer = document.getElementById("bestSellersTodayList");
    if (leftContainer) {
      const todayRanked = this.rankDishesFromOrders(todayOrders);
      leftContainer.innerHTML = this.renderDishRankList(todayRanked.slice(0, 5), "No sales on this day");
    }

    // Right card: All time
    const rightContainer = document.getElementById("bestSellersAllTimeList");
    if (rightContainer) {
      const allRanked = this.rankDishesFromOrders(allOrders);
      rightContainer.innerHTML = this.renderDishRankList(allRanked.slice(0, 5), "No sales recorded yet");
    }
  },

  rankDishesFromOrders(orders) {
    const map = {};
    orders.forEach(o => {
      (o.items || []).forEach(it => {
        const key = it.dishId || it.name;
        if (!map[key]) {
          map[key] = {
            id: key,
            name: it.name,
            qty: 0,
            revenue: 0,
            variant: it.variantName || ""
          };
        }
        const qty = Number(it.qty) || 1;
        const price = Number(it.unitPrice) || 0;
        map[key].qty += qty;
        map[key].revenue += (qty * price);
      });
    });

    return Object.values(map).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
  },

  renderDishRankList(items, emptyMsg) {
    if (!items || items.length === 0) {
      return `<div class="empty-mini-state">${emptyMsg}</div>`;
    }

    return items.map((it, idx) => {
      const rankBadge = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      return `
        <div class="ranked-dish-item">
          <div class="ranked-dish-left">
            <span class="rank-badge rank-${idx + 1}">${rankBadge}</span>
            <div class="dish-meta">
              <span class="dish-name">${it.name}</span>
              ${it.variant ? `<span class="dish-variant">${it.variant}</span>` : ""}
            </div>
          </div>
          <div class="ranked-dish-right">
            <span class="dish-qty"><strong>${it.qty}</strong> sold</span>
            <span class="dish-rev">${this.formatCurrency(it.revenue)}</span>
          </div>
        </div>
      `;
    }).join("");
  },

  openBestSellersModal() {
    const modal = document.getElementById("modalAllBestSellers");
    const container = document.getElementById("allBestSellersModalList");
    if (!modal || !container) return;

    const allOrders = this.getRawOrders();
    const ranked = this.rankDishesFromOrders(allOrders);

    let html = `
      <div class="modal-search-row">
        <input type="text" id="inputFilterModalDishes" class="input input-sm" placeholder="Search dishes..." />
      </div>
      <div class="ranked-dishes-full-list" id="modalFullDishesContainer">
        ${this.renderDishRankList(ranked, "No items found")}
      </div>
    `;
    container.innerHTML = html;

    const searchInput = document.getElementById("inputFilterModalDishes");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const q = e.target.value.toLowerCase().trim();
        const filtered = ranked.filter(it => it.name.toLowerCase().includes(q));
        const listEl = document.getElementById("modalFullDishesContainer");
        if (listEl) {
          listEl.innerHTML = this.renderDishRankList(filtered, "No matching dishes");
        }
      });
    }

    if (typeof UIController !== "undefined" && UIController.openModal) {
      UIController.openModal("modalAllBestSellers");
    } else {
      modal.classList.add("active");
    }
  },

  // --------------------------------------------------------------------------
  // 5. C4: Monthly Activity Heatmap (Rolling 12 Months × 31 Days)
  // --------------------------------------------------------------------------
  renderMonthlyHeatmap(allOrders = null) {
    const container = document.getElementById("monthlyHeatmapMatrix");
    if (!container) return;

    const orders = allOrders || this.getRawOrders();
    const now = new Date();

    // Matrix: Rolling 12 continuous months ending at current month × 31 days (1–31)
    // Structure: map['YYYY-MM-DD'] = { entries: count, amount: sum, cash: sum, upi: sum, card: sum }
    const dayMap = {};
    orders.forEach(o => {
      const d = new Date(o.created_at);
      if (isNaN(d.getTime())) return;
      const iso = this.formatDateIso(d);
      if (!dayMap[iso]) {
        dayMap[iso] = { entries: 0, amount: 0, cash: 0, upi: 0, card: 0 };
      }
      const amt = Number(o.grand_total) || 0;
      dayMap[iso].entries++;
      dayMap[iso].amount += amt;

      const mode = (o.payment_mode || "cash").toLowerCase();
      if (mode === "cash") dayMap[iso].cash += amt;
      else if (mode === "upi") dayMap[iso].upi += amt;
      else if (mode === "card") dayMap[iso].card += amt;
      else if (mode === "split" && o.payment_split) {
        dayMap[iso].cash += (Number(o.payment_split.cash) || 0);
        dayMap[iso].upi += (Number(o.payment_split.upi) || 0);
        dayMap[iso].card += (Number(o.payment_split.card) || 0);
      }
    });

    // Generate rolling 12 continuous months ending at current month
    const rollingMonths = [];
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (let offset = 11; offset >= 0; offset--) {
      // Use 1st day of month to avoid day-overflow bugs (e.g. Oct 31 -> Feb 31)
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = d.getFullYear();
      const mIdx = d.getMonth();
      const daysInMonth = new Date(y, mIdx + 1, 0).getDate();
      const shortYear = String(y).slice(-2);
      rollingMonths.push({
        year: y,
        monthIdx: mIdx,
        monthName: monthNames[mIdx],
        label: `${monthNames[mIdx]} '${shortYear}`,
        daysInMonth
      });
    }

    const metric = this.heatmapMetric || "entries";
    let maxVal = 0;
    rollingMonths.forEach(m => {
      for (let day = 1; day <= m.daysInMonth; day++) {
        const dateIso = `${m.year}-${String(m.monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const record = dayMap[dateIso];
        if (record) {
          const val = record[metric] || 0;
          if (val > maxVal) maxVal = val;
        }
      }
    });

    const accentRgb = this.getThemeAccentRgb();
    let gridHtml = "";

    // Header Row: Blank corner + Days 1 to 31
    gridHtml += `<div class="heatmap-col-header heatmap-corner">M / D</div>`;
    for (let day = 1; day <= 31; day++) {
      gridHtml += `<div class="heatmap-col-header">${day}</div>`;
    }

    // 12 Rolling Month Rows (Chronological: oldest month at top, current month at bottom)
    rollingMonths.forEach(m => {
      gridHtml += `<div class="heatmap-row-header">${m.label}</div>`;

      for (let day = 1; day <= 31; day++) {
        if (day > m.daysInMonth) {
          // Inactive day (e.g. Feb 30, April 31)
          gridHtml += `<div class="heatmap-cell heatmap-cell-disabled"></div>`;
          continue;
        }

        const dateIso = `${m.year}-${String(m.monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const record = dayMap[dateIso] || { entries: 0, amount: 0, cash: 0, upi: 0, card: 0 };
        const val = record[metric] || 0;

        let bgStyle = "var(--color-cloud)";
        let opacity = "0.5";
        if (val > 0 && maxVal > 0) {
          const ratio = Math.min(val / maxVal, 1);
          // Color ramp based on theme accent
          bgStyle = `rgba(${accentRgb}, ${0.18 + ratio * 0.82})`;
          opacity = "1";
        }

        const tooltipText = metric === "entries" 
          ? `${m.monthName} ${day}, ${m.year} — ${val} ${val === 1 ? 'entry' : 'entries'}`
          : `${m.monthName} ${day}, ${m.year} — ${this.formatCurrency(val)}`;

        gridHtml += `
          <div class="heatmap-cell ${val > 0 ? 'active' : ''}" 
               data-date="${dateIso}" 
               data-val="${val}" 
               data-tooltip="${tooltipText}"
               style="background: ${bgStyle}; opacity: ${opacity};">
          </div>
        `;
      }
    });

    container.innerHTML = gridHtml;
    this.bindMonthlyHeatmapInteractivity();
  },

  bindMonthlyHeatmapInteractivity() {
    const tooltip = document.getElementById("dashFloatingTooltip");
    document.querySelectorAll("#monthlyHeatmapMatrix .heatmap-cell.active").forEach(cell => {
      cell.addEventListener("mouseenter", (e) => {
        if (!tooltip) return;
        const text = cell.dataset.tooltip;
        const rect = cell.getBoundingClientRect();
        tooltip.textContent = text;
        tooltip.style.display = "block";
        tooltip.style.left = `${rect.left + rect.width / 2}px`;
        tooltip.style.top = `${rect.top - 36}px`;

        // Edge protection
        if (rect.left < 100) tooltip.classList.add("edge-left");
        else tooltip.classList.remove("edge-left");
        if (window.innerWidth - rect.right < 100) tooltip.classList.add("edge-right");
        else tooltip.classList.remove("edge-right");
      });

      cell.addEventListener("mouseleave", () => {
        if (tooltip) tooltip.style.display = "none";
      });

      // Click to drill-down into Entries Sales Journal
      cell.addEventListener("click", () => {
        const dateIso = cell.dataset.date;
        if (!dateIso) return;
        if (typeof UIController !== "undefined") {
          UIController.switchPage("entries", true);
          if (typeof EntriesController !== "undefined") {
            const picker = document.getElementById("entriesDatePicker");
            if (picker) {
              picker.value = dateIso;
              EntriesController.dateFilter = dateIso;
              EntriesController.currentPage = 1;
              EntriesController.renderEntriesView();
              UIController.showToast(`🔍 Showing entries for ${dateIso}`, "info");
            }
          }
        }
      });
    });
  },

  // --------------------------------------------------------------------------
  // 6. C5: Peak Hours Map (Day-Hour Heatmap: 7 Days × 24 Hours)
  // --------------------------------------------------------------------------
  renderPeakHoursMap(allOrders = null) {
    const container = document.getElementById("peakHoursMapMatrix");
    const callout = document.getElementById("peakHoursDynamicCallout");
    if (!container) return;

    const orders = allOrders || this.getRawOrders();
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    // 7 rows (days) × 24 cols (hours)
    const matrix = Array.from({ length: 7 }, () => Array(24).fill(0));

    const metric = this.peakMapMetric || "entries";
    let maxVal = 0;
    let peakDay = -1;
    let peakHour = -1;

    orders.forEach(o => {
      const d = new Date(o.created_at);
      if (isNaN(d.getTime())) return;
      const dayIdx = d.getDay();
      const hour = d.getHours();
      const val = metric === "entries" ? 1 : (Number(o.grand_total) || 0);
      matrix[dayIdx][hour] += val;

      if (matrix[dayIdx][hour] > maxVal) {
        maxVal = matrix[dayIdx][hour];
        peakDay = dayIdx;
        peakHour = hour;
      }
    });

    const accentRgb = this.getThemeAccentRgb();
    let gridHtml = "";

    // Header: Corner + 24 Hours (0 to 23)
    gridHtml += `<div class="peakmap-col-header peakmap-corner">Day / Hr</div>`;
    for (let h = 0; h < 24; h++) {
      const label = (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? "a" : "p");
      gridHtml += `<div class="peakmap-col-header">${label}</div>`;
    }

    // 7 Rows
    days.forEach((dayName, dIdx) => {
      gridHtml += `<div class="peakmap-row-header">${dayName}</div>`;
      for (let h = 0; h < 24; h++) {
        const val = matrix[dIdx][h];
        let bgStyle = "var(--color-cloud)";
        let opacity = "0.5";

        if (val > 0 && maxVal > 0) {
          const ratio = Math.min(val / maxVal, 1);
          bgStyle = `rgba(${accentRgb}, ${0.18 + ratio * 0.82})`;
          opacity = "1";
        }

        const h12 = (h % 12 === 0 ? 12 : h % 12) + ":00 " + (h < 12 ? "AM" : "PM");
        const tooltipText = metric === "entries" 
          ? `${dayName} at ${h12} — ${val} ${val === 1 ? 'order' : 'orders'}`
          : `${dayName} at ${h12} — ${this.formatCurrency(val)}`;

        gridHtml += `
          <div class="peakmap-cell ${val > 0 ? 'active' : ''}" 
               data-val="${val}" 
               data-tooltip="${tooltipText}"
               style="background: ${bgStyle}; opacity: ${opacity};">
          </div>
        `;
      }
    });

    container.innerHTML = gridHtml;

    // Dynamic Callout
    if (callout) {
      if (maxVal > 0 && peakDay >= 0 && peakHour >= 0) {
        const start12 = (peakHour % 12 === 0 ? 12 : peakHour % 12) + ":00 " + (peakHour < 12 ? "AM" : "PM");
        const nextH = (peakHour + 1) % 24;
        const end12 = (nextH % 12 === 0 ? 12 : nextH % 12) + ":00 " + (nextH < 12 ? "AM" : "PM");
        const valStr = metric === "entries" ? `${maxVal} orders` : this.formatCurrency(maxVal);
        callout.innerHTML = `⚡ <strong>Busiest Time:</strong> ${days[peakDay]} ${start12} – ${end12} (${valStr})`;
        callout.style.display = "inline-flex";
      } else {
        callout.style.display = "none";
      }
    }

    this.bindPeakMapInteractivity();
  },

  bindPeakMapInteractivity() {
    const tooltip = document.getElementById("dashFloatingTooltip");
    document.querySelectorAll("#peakHoursMapMatrix .peakmap-cell.active").forEach(cell => {
      cell.addEventListener("mouseenter", (e) => {
        if (!tooltip) return;
        const text = cell.dataset.tooltip;
        const rect = cell.getBoundingClientRect();
        tooltip.textContent = text;
        tooltip.style.display = "block";
        tooltip.style.left = `${rect.left + rect.width / 2}px`;
        tooltip.style.top = `${rect.top - 36}px`;

        if (rect.left < 100) tooltip.classList.add("edge-left");
        else tooltip.classList.remove("edge-left");
        if (window.innerWidth - rect.right < 100) tooltip.classList.add("edge-right");
        else tooltip.classList.remove("edge-right");
      });

      cell.addEventListener("mouseleave", () => {
        if (tooltip) tooltip.style.display = "none";
      });
    });
  },

  // --------------------------------------------------------------------------
  // 7. C6: Revisit Frequency / Time Between Visits (TBV)
  // --------------------------------------------------------------------------
  renderTbvHistogram(orders) {
    const container = document.getElementById("chartTbvHistogramContainer");
    if (!container) return;

    // Group orders by phone and calculate intervals between visits
    const guestOrders = {};
    orders.forEach(o => {
      const phone = (o.customer_phone || "").trim();
      if (!phone || phone.toLowerCase() === "guest") return;
      if (!guestOrders[phone]) guestOrders[phone] = [];
      guestOrders[phone].push(new Date(o.created_at).getTime());
    });

    const intervals = [];
    Object.values(guestOrders).forEach(dates => {
      if (dates.length < 2) return;
      dates.sort((a, b) => a - b);
      for (let i = 0; i < dates.length - 1; i++) {
        const diffDays = Math.round((dates[i + 1] - dates[i]) / 86400000);
        if (diffDays >= 0) intervals.push(diffDays);
      }
    });

    const buckets = [
      { key: "1-7d", label: "1–7 Days", count: 0, color: "var(--brand-accent)" },
      { key: "8-14d", label: "8–14 Days", count: 0, color: "var(--brand-primary)" },
      { key: "15-30d", label: "15–30 Days", count: 0, color: "var(--text-muted)" },
      { key: "30d+", label: "30+ Days", count: 0, color: "var(--text-dim)" }
    ];

    intervals.forEach(d => {
      if (d <= 7) buckets[0].count++;
      else if (d <= 14) buckets[1].count++;
      else if (d <= 30) buckets[2].count++;
      else buckets[3].count++;
    });

    const totalIntervals = intervals.length;
    let html = "";
    buckets.forEach(b => {
      const pct = totalIntervals > 0 ? ((b.count / totalIntervals) * 100).toFixed(1) : 0;
      html += `
        <div class="tbv-bucket-row">
          <div class="tbv-meta">
            <span class="tbv-label">${b.label}</span>
            <span class="tbv-values"><strong>${b.count}</strong> visits (${pct}%)</span>
          </div>
          <div class="tbv-track">
            <div class="tbv-fill" style="width: ${pct}%; background: ${b.color};"></div>
          </div>
        </div>
      `;
    });

    if (totalIntervals === 0) {
      html += `<div class="empty-mini-state" style="margin-top: 10px;">More repeat orders needed to analyze revisit frequency</div>`;
    }

    container.innerHTML = html;
  },

  // --------------------------------------------------------------------------
  // 8. Sidebar Intelligence Column
  // --------------------------------------------------------------------------
  renderTodayHeroWidget() {
    const orders = this.getRawOrders();
    const todayIso = this.getTodayIso();
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayIso = this.formatDateIso(yesterdayDate);

    const todayOrders = orders.filter(o => this.formatDateIso(new Date(o.created_at)) === todayIso);
    const yesterdayOrders = orders.filter(o => this.formatDateIso(new Date(o.created_at)) === yesterdayIso);

    const todayRev = todayOrders.reduce((sum, o) => sum + (Number(o.grand_total) || 0), 0);
    const yestRev = yesterdayOrders.reduce((sum, o) => sum + (Number(o.grand_total) || 0), 0);
    const todayCount = todayOrders.length;
    const yestCount = yesterdayOrders.length;

    const elHeroVal = document.getElementById("todayHeroValue");
    const elHeroDelta = document.getElementById("todayHeroDelta");
    const elToggleBtn = document.getElementById("btnToggleHeroMetric");

    if (this.todayHeroMetric === "amount") {
      if (elHeroVal) elHeroVal.textContent = this.formatCurrency(todayRev);
      const delta = yestRev > 0 ? ((todayRev - yestRev) / yestRev) * 100 : (todayRev > 0 ? 100 : 0);
      if (elHeroDelta) this.renderTrendPill(elHeroDelta, delta, "vs yesterday");
      if (elToggleBtn) elToggleBtn.innerHTML = `<span>Switch to <strong># Orders</strong></span>`;
    } else {
      if (elHeroVal) elHeroVal.textContent = `${todayCount} Orders`;
      const delta = yestCount > 0 ? ((todayCount - yestCount) / yestCount) * 100 : (todayCount > 0 ? 100 : 0);
      if (elHeroDelta) this.renderTrendPill(elHeroDelta, delta, "vs yesterday");
      if (elToggleBtn) elToggleBtn.innerHTML = `<span>Switch to <strong>₹ Revenue</strong></span>`;
    }
  },

  renderPaymentDonut(orders) {
    const container = document.getElementById("chartPaymentDonutContainer");
    if (!container) return;

    let upi = 0, cash = 0, card = 0;
    orders.forEach(o => {
      const mode = (o.payment_mode || "cash").toLowerCase();
      const tot = Number(o.grand_total) || 0;
      if (mode === "upi") upi += tot;
      else if (mode === "cash") cash += tot;
      else if (mode === "card") card += tot;
      else if (mode === "split" && o.payment_split) {
        upi += (Number(o.payment_split.upi) || 0);
        cash += (Number(o.payment_split.cash) || 0);
        card += (Number(o.payment_split.card) || 0);
      }
    });

    const total = upi + cash + card;
    const slices = [
      { label: "UPI", amt: upi, color: "var(--brand-accent)" },
      { label: "Cash", amt: cash, color: "var(--brand-primary)" },
      { label: "Card", amt: card, color: "var(--text-muted)" }
    ];

    container.innerHTML = this.renderPureSvgDonut(slices, total, "Payment Mix");
  },

  renderCustomerTierDonut(orders) {
    const container = document.getElementById("chartCustomerTierDonutContainer");
    if (!container) return;

    const guestMap = {};
    orders.forEach(o => {
      const p = (o.customer_phone || "").trim();
      if (!p || p.toLowerCase() === "guest") return;
      guestMap[p] = (guestMap[p] || 0) + 1;
    });

    let newGuests = 0;
    let regulars = 0;
    let vips = 0;

    Object.values(guestMap).forEach(cnt => {
      if (cnt === 1) newGuests++;
      else if (cnt <= 4) regulars++;
      else vips++;
    });

    const total = newGuests + regulars + vips;
    const slices = [
      { label: "New (1 visit)", amt: newGuests, color: "var(--border-color)" },
      { label: "Regular (2-4)", amt: regulars, color: "var(--brand-primary)" },
      { label: "VIP (5+)", amt: vips, color: "var(--brand-accent)" }
    ];

    container.innerHTML = this.renderPureSvgDonut(slices, total, "Customer Tiers", true);
  },

  renderPureSvgDonut(slices, total, title, isCount = false) {
    if (total === 0) {
      return `
        <div class="empty-mini-state">
          <span>No transaction data available</span>
        </div>
      `;
    }

    const size = 160;
    const strokeWidth = 22;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;

    let accumulatedOffset = 0;
    let pathsHtml = "";

    slices.forEach(s => {
      const pct = s.amt / total;
      const strokeDash = pct * circumference;
      const strokeGap = circumference - strokeDash;
      pathsHtml += `
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" 
                fill="none" 
                stroke="${s.color}" 
                stroke-width="${strokeWidth}"
                stroke-dasharray="${strokeDash} ${strokeGap}"
                stroke-dashoffset="${-accumulatedOffset}"
                transform="rotate(-90 ${size / 2} ${size / 2})"
        />
      `;
      accumulatedOffset += strokeDash;
    });

    let legendHtml = slices.map(s => {
      const pct = ((s.amt / total) * 100).toFixed(1);
      const valStr = isCount ? `${s.amt} guests` : this.formatCurrency(s.amt);
      return `
        <div class="donut-legend-item">
          <span class="legend-dot" style="background: ${s.color};"></span>
          <span class="legend-label">${s.label}</span>
          <span class="legend-val"><strong>${pct}%</strong> · ${valStr}</span>
        </div>
      `;
    }).join("");

    return `
      <div class="donut-wrapper">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size}" class="donut-svg">
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="var(--border-color)" stroke-width="${strokeWidth}" opacity="0.4" />
          ${pathsHtml}
        </svg>
        <div class="donut-legend">
          ${legendHtml}
        </div>
      </div>
    `;
  },

  renderTopCustomers(orders) {
    const container = document.getElementById("dashTopCustomersList");
    if (!container) return;

    const guestMap = {};
    orders.forEach(o => {
      const p = (o.customer_phone || "").trim();
      if (!p || p.toLowerCase() === "guest") return;
      if (!guestMap[p]) {
        guestMap[p] = { phone: p, count: 0, totalSpend: 0 };
      }
      guestMap[p].count++;
      guestMap[p].totalSpend += (Number(o.grand_total) || 0);
    });

    const ranked = Object.values(guestMap).sort((a, b) => b.totalSpend - a.totalSpend || b.count - a.count).slice(0, 5);

    if (ranked.length === 0) {
      container.innerHTML = `<div class="empty-mini-state">No customer purchase history yet</div>`;
      return;
    }

    container.innerHTML = ranked.map((g, idx) => {
      const tierBadge = g.count >= 5 ? "👑 VIP" : g.count >= 2 ? "⭐ Regular" : "🌱 Guest";
      return `
        <div class="top-customer-row">
          <div class="customer-info">
            <span class="customer-rank">#${idx + 1}</span>
            <div class="customer-meta">
              <span class="customer-phone">${g.phone}</span>
              <span class="customer-tier-badge">${tierBadge} · ${g.count} visits</span>
            </div>
          </div>
          <div class="customer-spend">
            <strong>${this.formatCurrency(g.totalSpend)}</strong>
          </div>
        </div>
      `;
    }).join("");
  },

  // --------------------------------------------------------------------------
  // 9. Live Recent Activity Stream
  // --------------------------------------------------------------------------
  renderRecentActivity(orders) {
    const container = document.getElementById("dashRecentActivityList");
    if (!container) return;

    const recent = orders.slice(0, 10);
    if (recent.length === 0) {
      container.innerHTML = `
        <div class="empty-mini-state">
          <p>No transactions recorded yet. Settle an order in POS to see live activity stream.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = recent.map(o => {
      const d = new Date(o.created_at);
      const timeStr = !isNaN(d.getTime()) ? d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "";
      const typeBadge = (o.order_type || "dine-in").toLowerCase() === "takeaway" ? "🛍️ Takeaway" : (o.order_type === "delivery" ? "🚚 Delivery" : `🍽️ ${o.table_name || 'Table'}`);
      const itemsSummary = (o.items || []).map(it => `${it.qty}x ${it.name}`).join(", ");
      const paymentMode = (o.payment_mode || "cash").toUpperCase();

      return `
        <div class="activity-stream-item">
          <div class="activity-left">
            <div class="activity-header-line">
              <span class="activity-type-pill">${typeBadge}</span>
              <span class="activity-order-no">${o.order_number || o.id}</span>
              <span class="activity-phone">${o.customer_phone || 'Guest'}</span>
            </div>
            <div class="activity-items" title="${itemsSummary}">${itemsSummary}</div>
          </div>
          <div class="activity-right">
            <span class="activity-amount">${this.formatCurrency(o.grand_total)}</span>
            <span class="activity-time">${paymentMode} · ${timeStr}</span>
          </div>
        </div>
      `;
    }).join("");
  }
};

if (typeof window !== "undefined") {
  window.DashboardController = DashboardController;
}
