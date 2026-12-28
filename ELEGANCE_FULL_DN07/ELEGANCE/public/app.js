/**
 * ÉLÉGANCE FASHION STORE - CLIENT JAVASCRIPT APPLICATION
 * Handles all 9 functional requirements, POS, inventory, returns, reports, and RBAC
 */

const App = {
  // State
  currentUser: null,
  currentRole: null, // 'admin', 'sales', 'warehouse'
  activeView: 'dashboard',
  cart: [],
  
  // Cache
  categories: [],
  models: [],
  variants: [],
  customers: [],
  suppliers: [],
  invoices: [],
  returns: [],
  users: [],
  
  // Charts
  dashboardChart: null,
  reportsChart: null,

  // Initialize
  init: async function() {
    this.updateClock();
    setInterval(() => this.updateClock(), 1000);

    localStorage.removeItem('elegance_user');
    if (!sessionStorage.getItem('token')) return this.openModal('modal-login');
    try {
      const res = await this.api('/api/auth/me');
      this.startSession(res.user);
    } catch {
      this.openModal('modal-login');
    }
  },

  startSession: function(user) {
    this.currentUser = user;
    this.currentRole = user.role;
    this.applyUserRoleUI();
    document.body.classList.remove('signed-out');
    this.closeModal('modal-login');
    document.getElementById('login-form').reset();
    this.navigate({admin:'dashboard',sales:'pos',warehouse:'models'}[user.role]);
  },

  updateClock: function() {
    const clockEl = document.getElementById('current-date-clock');
    if (clockEl) {
      const now = new Date();
      const options = { weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
      clockEl.innerText = now.toLocaleDateString('vi-VN', options);
    }
  },

  // Role-Based Access Control (RBAC)
  applyUserRoleUI: function() {
    const roleBadges = {
      admin: { name: 'Quản trị viên (Admin)', class: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
      sales: { name: 'Nhân viên Bán hàng', class: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
      warehouse: { name: 'Nhân viên Kho', class: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' }
    };

    const badge = roleBadges[this.currentRole] || roleBadges.admin;
    document.getElementById('role-badge').innerText = badge.name;
    document.getElementById('role-badge').className = `px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badge.class}`;
    document.getElementById('user-display-name').innerText = this.currentUser.full_name;
    document.getElementById('user-username').innerText = `@${this.currentUser.username}`;
    document.getElementById('user-avatar').innerText = this.currentUser.full_name.split(' ').map(n => n[0]).slice(-2).join('');

    // Toggle menu items based on role
    document.querySelectorAll('[data-role-perm]').forEach(el => {
      const allowedRoles = el.getAttribute('data-role-perm').split(',');
      if (allowedRoles.includes(this.currentRole)) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });

    document.querySelectorAll('[data-role-section]').forEach(el => {
      const sec = el.getAttribute('data-role-section');
      if (this.currentRole === 'admin') {
        el.classList.remove('hidden');
      } else if (this.currentRole === 'sales' && sec === 'sales') {
        el.classList.remove('hidden');
      } else if (this.currentRole === 'warehouse' && sec === 'warehouse') {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });
  },

  // Navigation
  navigate: function(viewId) {
    if (!this.currentUser) return;
    const salesAllowed = ['pos', 'invoices', 'returns', 'customers'];
    const warehouseAllowed = ['models', 'categories', 'suppliers', 'imports'];

    if (this.currentRole === 'sales' && !salesAllowed.includes(viewId)) {
      this.showToast('Bạn không có quyền truy cập chức năng này (Quyền: Nhân viên bán hàng)', 'warning');
      viewId = 'pos';
    } else if (this.currentRole === 'warehouse' && !warehouseAllowed.includes(viewId)) {
      this.showToast('Bạn không có quyền truy cập chức năng này (Quyền: Nhân viên kho)', 'warning');
      viewId = 'models';
    }

    this.activeView = viewId;

    // Update active class on nav items
    document.querySelectorAll('.nav-item').forEach(el => {
      if (el.getAttribute('data-nav') === viewId) {
        el.classList.add('bg-indigo-600', 'text-white', 'shadow-md');
        el.classList.remove('text-slate-300', 'hover:bg-slate-800/70');
      } else {
        el.classList.remove('bg-indigo-600', 'text-white', 'shadow-md');
        el.classList.add('text-slate-300', 'hover:bg-slate-800/70');
      }
    });

    // Hide all views, show target view
    document.querySelectorAll('.page-view').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById(`view-${viewId}`);
    if (target) {
      target.classList.remove('hidden');
    }

    // Set page title
    const titles = {
      dashboard: { title: 'Tổng Quan Hệ Thống', sub: 'Số liệu kinh doanh & hoạt động thời trang thực tế' },
      pos: { title: 'Bán Hàng Tại Quầy (POS)', sub: 'Lập hóa đơn, kiểm tra tồn kho & tích điểm thẻ VIP' },
      invoices: { title: 'Quản Lý Hóa Đơn Bán Hàng', sub: 'Lịch sử giao dịch, chi tiết hóa đơn & in lại bill' },
      returns: { title: 'Quản Lý Đổi - Trả Hàng', sub: 'Chính sách đổi trả trong vòng 7 ngày kể từ ngày mua' },
      customers: { title: 'Khách Hàng & Thẻ Thành Viên', sub: 'Đăng ký thẻ, in thẻ VIP sang trọng, quản lý điểm tích lũy' },
      models: { title: 'Mẫu Áo & Biến Thể Thời Trang', sub: 'Quản lý theo mẫu áo, kích cỡ (S/M/L/XL) & màu sắc' },
      categories: { title: 'Danh Mục Mẫu Áo', sub: 'Phân loại: Áo thun, sơ mi, áo khoác, polo, len, vest...' },
      suppliers: { title: 'Nhà Cung Cấp Thời Trang', sub: 'Đối tác dệt may, vải & nguồn hàng áo thời trang' },
      imports: { title: 'Quản Lý Nhập Hàng', sub: 'Lập phiếu nhập kho & tự động cộng số lượng tồn' },
      reports: { title: 'Báo Cáo Thống Kê Định Kỳ', sub: 'Doanh thu, bán chạy nhất, tồn kho lâu, sắp hết hàng, top VIP' },
      users: { title: 'Quản Trị Người Dùng & Phân Quyền', sub: 'Cấp tài khoản, phân quyền chức vụ & quản lý mật khẩu' }
    };

    const info = titles[viewId] || { title: 'Hệ Thống Quản Lý', sub: 'Cửa hàng áo thời trang' };
    document.getElementById('page-title').innerText = info.title;
    document.getElementById('page-subtitle').innerText = info.sub;

    // View specific loader
    if (viewId === 'dashboard') this.loadDashboardData();
    if (viewId === 'pos') this.setupPosView();
    if (viewId === 'invoices') this.loadInvoices();
    if (viewId === 'returns') this.loadReturns();
    if (viewId === 'customers') this.loadCustomers();
    if (viewId === 'models') this.loadModels();
    if (viewId === 'categories') this.loadCategories();
    if (viewId === 'suppliers') this.loadSuppliers();
    if (viewId === 'imports') this.loadImports();
    if (viewId === 'reports') this.loadReports();
    if (viewId === 'users') this.loadUsers();
  },

  // API Request Helper
  api: async function(url, options = {}) {
    try {
      const token = sessionStorage.getItem('token');
      const response = await fetch(url, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(token ? {Authorization:'Bearer '+token} : {}) }
      });
      const data = await response.json();
      if (response.status === 401 && token && url !== '/api/auth/login') {
        sessionStorage.removeItem('token');
        location.reload();
      }
      if (!response.ok) {
        throw new Error(data.error || 'Có lỗi xảy ra trên máy chủ');
      }
      return data;
    } catch (err) {
      this.showToast(err.message, 'error');
      throw err;
    }
  },


  // ==============================================================
  // 1. DASHBOARD
  // ==============================================================
  loadDashboardData: async function() {
    try {
      const stats = await this.api('/api/stats');
      document.getElementById('kpi-revenue').innerText = this.formatCurrency(stats.total_revenue);
      document.getElementById('kpi-models').innerText = stats.total_models;
      document.getElementById('kpi-stock').innerText = stats.total_stock.toLocaleString('vi-VN');
      document.getElementById('kpi-customers').innerText = stats.total_customers;
      document.getElementById('kpi-low-stock-sub').innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1"></i>Sắp hết hàng: <strong>${stats.low_stock_count}</strong>`;
      document.getElementById('low-stock-badge').innerText = `${stats.low_stock_count} món`;

      // Load reports data for charts & tables
      const reports = await this.api('/api/reports?period=all');

      // 1. Render Dashboard Revenue Chart
      this.renderDashboardChart(reports.revenue_chart);

      // 2. Render Low Stock alert list
      const lowStockContainer = document.getElementById('dashboard-low-stock-list');
      if (reports.low_stock.length === 0) {
        lowStockContainer.innerHTML = '<div class="text-xs text-slate-400 py-4 text-center">Tất cả sản phẩm đều đủ tồn kho an toàn!</div>';
      } else {
        lowStockContainer.innerHTML = reports.low_stock.map(item => `
          <div class="flex items-center justify-between p-2 rounded-lg bg-rose-50/70 border border-rose-100 text-xs">
            <div>
              <p class="font-bold text-slate-800">${item.model_name}</p>
              <p class="text-[11px] text-slate-500">Mã SKU: ${item.variant_id} | Size: <strong>${item.size}</strong> - Màu: <strong>${item.color}</strong></p>
            </div>
            <div class="text-right">
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white">Tồn: ${item.stock_quantity}</span>
            </div>
          </div>
        `).join('');
      }

      // 3. Render Top Bestsellers
      const bestsellersBody = document.getElementById('dashboard-bestsellers');
      bestsellersBody.innerHTML = reports.bestsellers.slice(0, 5).map(item => `
        <tr class="hover:bg-slate-50">
          <td class="py-2 px-3 font-semibold text-slate-800">${item.name}</td>
          <td class="py-2 px-3 text-slate-500">${item.category_name}</td>
          <td class="py-2 px-3 text-right font-bold text-indigo-600">${item.total_sold} áo</td>
          <td class="py-2 px-3 text-right font-semibold text-slate-900">${this.formatCurrency(item.total_revenue)}</td>
        </tr>
      `).join('');

      // 4. Render Recent Invoices
      const recentInvoices = await this.api('/api/invoices');
      const invoiceTbody = document.getElementById('dashboard-recent-invoices');
      invoiceTbody.innerHTML = recentInvoices.slice(0, 5).map(inv => `
        <tr class="hover:bg-slate-50">
          <td class="py-2 px-3 font-mono font-bold text-indigo-600">${inv.invoice_id}</td>
          <td class="py-2 px-3 text-slate-800 font-medium">${inv.customer_name}</td>
          <td class="py-2 px-3 text-slate-400 text-[11px]">${inv.invoice_date.split(' ')[0]}</td>
          <td class="py-2 px-3 text-right font-bold text-slate-900">${this.formatCurrency(inv.total_amount)}</td>
          <td class="py-2 px-3 text-center">${this.renderInvoiceStatusBadge(inv.status)}</td>
        </tr>
      `).join('');

    } catch (e) {
      console.error(e);
    }
  },

  renderDashboardChart: function(data) {
    const ctx = document.getElementById('dashboardRevenueChart');
    if (!window.Chart) return;
    if (!ctx) return;

    if (this.dashboardChart) {
      this.dashboardChart.destroy();
    }

    const labels = data.slice().reverse().map(d => d.date);
    const amounts = data.slice().reverse().map(d => d.daily_revenue);

    this.dashboardChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels.length ? labels : ['Hôm nay'],
        datasets: [{
          label: 'Doanh thu (VNĐ)',
          data: amounts.length ? amounts : [0],
          borderColor: '#4f46e5',
          backgroundColor: 'rgba(79, 70, 229, 0.08)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointBackgroundColor: '#4f46e5',
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => `Doanh thu: ${this.formatCurrency(context.raw)}`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: (val) => val >= 1000000 ? `${(val/1000000).toFixed(1)}Tr` : `${(val/1000).toFixed(0)}k`
            }
          }
        }
      }
    });
  },

  // ==============================================================
  // 2. POS - BÁN HÀNG TẠI QUẦY
  // ==============================================================
  setupPosView: async function() {
    this.categories = await this.api('/api/categories');
    this.variants = await this.api('/api/variants');
    this.customers = await this.api('/api/customers');

    // Populate Category filter
    const catSelect = document.getElementById('pos-category-filter');
    catSelect.innerHTML = '<option value="">Tất cả danh mục</option>' + 
      this.categories.map(c => `<option value="${c.category_id}">${c.name}</option>`).join('');

    // Populate Customer select
    const custSelect = document.getElementById('pos-customer-select');
    custSelect.innerHTML = `
      <option value="KH000">Khách vãng lai (Không có thẻ thành viên)</option>
      ${this.customers.filter(c => c.customer_id !== 'KH000' && c.status === 'active').map(c => `
        <option value="${c.customer_id}">${c.full_name} - ${c.phone} (${c.points} điểm VIP)</option>
      `).join('')}
    `;

    this.filterPosVariants();
    this.renderPosCart();
  },

  filterPosVariants: function() {
    const search = (document.getElementById('pos-search-input').value || '').toLowerCase().trim();
    const catId = document.getElementById('pos-category-filter').value;

    const filtered = this.variants.filter(v => {
      if (v.status === 'stopped') return false; // Không hiển thị sản phẩm ngừng kinh doanh
      if (catId && v.category_name !== (this.categories.find(c => c.category_id === catId)?.name)) return false;
      if (search) {
        const text = `${v.model_name} ${v.variant_id} ${v.size} ${v.color} ${v.brand}`.toLowerCase();
        return text.includes(search);
      }
      return true;
    });

    const grid = document.getElementById('pos-variants-grid');
    if (filtered.length === 0) {
      grid.innerHTML = '<div class="col-span-full py-12 text-center text-xs text-slate-400">Không tìm thấy sản phẩm phù hợp.</div>';
      return;
    }

    grid.innerHTML = filtered.map(v => {
      const isOutOfStock = v.stock_quantity <= 0;
      return `
        <div onclick="${isOutOfStock ? '' : `App.addToCart('${v.variant_id}')`}" 
             class="group relative bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm hover:shadow-md transition flex flex-col justify-between cursor-pointer ${isOutOfStock ? 'opacity-50 cursor-not-allowed bg-slate-50' : 'hover:border-indigo-400'}">
          <div class="relative w-full aspect-square rounded-lg overflow-hidden bg-slate-100 mb-2">
            <img src="${v.image_url || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=300'}" alt="${v.model_name}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300">
            <div class="absolute top-1.5 left-1.5">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-900/80 text-white backdrop-blur-sm">Size ${v.size}</span>
            </div>
            <div class="absolute bottom-1.5 right-1.5">
              ${isOutOfStock ? 
                '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">Hết hàng</span>' : 
                `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${v.stock_quantity < 5 ? 'bg-amber-500' : 'bg-emerald-600'} text-white">Còn: ${v.stock_quantity}</span>`
              }
            </div>
          </div>
          <div>
            <h5 class="text-xs font-bold text-slate-800 truncate" title="${v.model_name}">${v.model_name}</h5>
            <div class="flex items-center justify-between text-[11px] text-slate-500 mt-0.5">
              <span class="truncate">${v.color} - ${v.brand || 'Boutique'}</span>
              <span class="font-mono text-[10px] text-slate-400">${v.variant_id}</span>
            </div>
            <div class="mt-1 flex items-center justify-between">
              <span class="font-bold text-indigo-600 text-xs">${this.formatCurrency(v.sale_price)}</span>
              ${!isOutOfStock ? '<span class="w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center text-[10px] group-hover:bg-indigo-600 group-hover:text-white transition"><i class="fa-solid fa-plus"></i></span>' : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  addToCart: function(variantId) {
    const variant = this.variants.find(v => v.variant_id === variantId);
    if (!variant) return;

    if (variant.stock_quantity <= 0) {
      this.showToast(`Sản phẩm ${variant.model_name} (Size ${variant.size} - Màu ${variant.color}) đã hết hàng!`, 'error');
      return;
    }

    const existing = this.cart.find(it => it.variant_id === variantId);
    if (existing) {
      if (existing.quantity + 1 > variant.stock_quantity) {
        this.showToast(`Không thể thêm! Tồn kho chỉ còn ${variant.stock_quantity} sản phẩm.`, 'warning');
        return;
      }
      existing.quantity += 1;
    } else {
      this.cart.push({
        variant_id: variant.variant_id,
        model_name: variant.model_name,
        size: variant.size,
        color: variant.color,
        unit_price: variant.sale_price,
        quantity: 1,
        discount: 0,
        max_stock: variant.stock_quantity
      });
    }

    this.renderPosCart();
  },

  updateCartQty: function(variantId, delta) {
    const item = this.cart.find(it => it.variant_id === variantId);
    if (!item) return;

    const newQty = item.quantity + delta;
    if (newQty <= 0) {
      this.removeFromCart(variantId);
      return;
    }

    if (newQty > item.max_stock) {
      this.showToast(`Số lượng vượt quá tồn kho hiện tại (${item.max_stock})!`, 'warning');
      return;
    }

    item.quantity = newQty;
    this.renderPosCart();
  },

  removeFromCart: function(variantId) {
    this.cart = this.cart.filter(it => it.variant_id !== variantId);
    this.renderPosCart();
  },

  clearCart: function() {
    this.cart = [];
    this.renderPosCart();
  },

  onPosCustomerChange: function() {
    const custId = document.getElementById('pos-customer-select').value;
    const infoBox = document.getElementById('pos-customer-info');
    const pointsRow = document.getElementById('pos-points-earn-row');

    if (custId === 'KH000') {
      infoBox.classList.add('hidden');
      pointsRow.classList.add('hidden');
    } else {
      const cust = this.customers.find(c => c.customer_id === custId);
      if (cust) {
        document.getElementById('pos-cust-name').innerText = cust.full_name;
        document.getElementById('pos-cust-phone').innerText = cust.phone;
        document.getElementById('pos-cust-points').innerText = `${cust.points} điểm`;
        infoBox.classList.remove('hidden');
        pointsRow.classList.remove('hidden');
      }
    }
    this.renderPosCart();
  },

  renderPosCart: function() {
    const tbody = document.getElementById('pos-cart-items');
    if (!tbody) return;

    if (this.cart.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-400 text-xs">Giỏ hàng đang trống. Vui lòng chọn áo để bán.</td></tr>';
      document.getElementById('pos-total-qty').innerText = '0';
      document.getElementById('pos-subtotal').innerText = '0 ₫';
      document.getElementById('pos-total-amount').innerText = '0 ₫';
      document.getElementById('pos-points-earn').innerText = '+0 điểm';
      return;
    }

    let totalQty = 0;
    let subtotal = 0;

    tbody.innerHTML = this.cart.map(it => {
      const lineTotal = (it.quantity * it.unit_price) - it.discount;
      totalQty += it.quantity;
      subtotal += lineTotal;

      return `
        <tr class="hover:bg-slate-50 text-xs">
          <td class="py-2.5 px-2.5">
            <div class="font-bold text-slate-800 leading-tight">${it.model_name}</div>
            <div class="text-[11px] text-slate-500">${it.variant_id} (Size ${it.size}, ${it.color})</div>
          </td>
          <td class="py-2.5 px-2 text-center">
            <div class="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
              <button onclick="App.updateCartQty('${it.variant_id}', -1)" class="px-2 py-0.5 text-slate-500 hover:bg-slate-100 font-bold">-</button>
              <span class="px-2 py-0.5 font-bold text-slate-800 text-xs">${it.quantity}</span>
              <button onclick="App.updateCartQty('${it.variant_id}', 1)" class="px-2 py-0.5 text-slate-500 hover:bg-slate-100 font-bold">+</button>
            </div>
          </td>
          <td class="py-2.5 px-2 text-right font-medium text-slate-600">${this.formatCurrency(it.unit_price)}</td>
          <td class="py-2.5 px-2 text-right font-bold text-slate-900">${this.formatCurrency(lineTotal)}</td>
          <td class="py-2.5 px-1 text-center">
            <button onclick="App.removeFromCart('${it.variant_id}')" class="text-rose-400 hover:text-rose-600 p-1">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    const earnedPoints = Math.floor(subtotal / 10000);

    document.getElementById('pos-total-qty').innerText = totalQty;
    document.getElementById('pos-subtotal').innerText = this.formatCurrency(subtotal);
    document.getElementById('pos-total-amount').innerText = this.formatCurrency(subtotal);
    document.getElementById('pos-points-earn').innerText = `+${earnedPoints} điểm`;
  },

  checkoutInvoice: async function() {
    if (this.cart.length === 0) {
      this.showToast('Vui lòng chọn ít nhất 1 sản phẩm vào giỏ hàng!', 'warning');
      return;
    }

    const customerId = document.getElementById('pos-customer-select').value;
    const paymentMethod = document.getElementById('pos-payment-method').value;

    const payload = {
      customer_id: customerId,
      user_id: this.currentUser.user_id,
      payment_method: paymentMethod,
      items: this.cart.map(it => ({
        variant_id: it.variant_id,
        quantity: it.quantity,
        unit_price: it.unit_price,
        discount: it.discount
      }))
    };

    try {
      const btn = document.getElementById('pos-checkout-btn');
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i>Đang xử lý thanh toán...';

      const res = await this.api('/api/invoices', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      this.showToast(`Lập hóa đơn ${res.invoice_id} thành công!`, 'success');

      // Clear cart
      this.cart = [];
      this.renderPosCart();

      // Refresh stock data
      this.variants = await this.api('/api/variants');
      this.filterPosVariants();

      // Open print bill modal
      this.viewInvoiceDetail(res.invoice_id);

    } catch (e) {
      console.error(e);
    } finally {
      const btn = document.getElementById('pos-checkout-btn');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-circle-check mr-2"></i>Thanh Toán & In Hóa Đơn';
    }
  },

  // ==============================================================
  // 3. INVOICES
  // ==============================================================
  loadInvoices: async function() {
    this.invoices = await this.api('/api/invoices');
    this.filterInvoices();
  },

  filterInvoices: function() {
    const q = (document.getElementById('invoice-search').value || '').toLowerCase().trim();
    const statusFilter = document.getElementById('invoice-status-filter').value;

    const filtered = this.invoices.filter(inv => {
      if (statusFilter && inv.status !== statusFilter) return false;
      if (q) {
        const text = `${inv.invoice_id} ${inv.customer_name} ${inv.customer_phone || ''} ${inv.staff_name}`.toLowerCase();
        return text.includes(q);
      }
      return true;
    });

    const tbody = document.getElementById('invoices-table-body');
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-8 text-center text-slate-400">Không có hóa đơn nào.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(inv => `
      <tr class="hover:bg-slate-50 transition">
        <td class="py-3 px-4 font-mono font-bold text-indigo-600">${inv.invoice_id}</td>
        <td class="py-3 px-4 font-semibold text-slate-800">${inv.customer_name}</td>
        <td class="py-3 px-4 text-slate-500">${inv.customer_phone || '-'}</td>
        <td class="py-3 px-4 text-slate-600">${inv.staff_name}</td>
        <td class="py-3 px-4 text-slate-500">${inv.invoice_date}</td>
        <td class="py-3 px-4"><span class="px-2 py-0.5 rounded text-[11px] bg-slate-100 text-slate-700 font-medium">${inv.payment_method}</span></td>
        <td class="py-3 px-4 text-right font-bold text-slate-900">${this.formatCurrency(inv.total_amount)}</td>
        <td class="py-3 px-4 text-center">${this.renderInvoiceStatusBadge(inv.status)}</td>
        <td class="py-3 px-4 text-center">
          <button onclick="App.viewInvoiceDetail('${inv.invoice_id}')" class="px-2.5 py-1 rounded bg-indigo-50 text-indigo-600 hover:bg-indigo-100 font-semibold text-xs transition">
            <i class="fa-solid fa-eye mr-1"></i>Xem & In
          </button>
        </td>
      </tr>
    `).join('');
  },

  viewInvoiceDetail: async function(invoiceId) {
    try {
      const inv = await this.api(`/api/invoices?id=${invoiceId}`);
      document.getElementById('inv-modal-id').innerText = inv.invoice_id;
      document.getElementById('inv-modal-date').innerText = inv.invoice_date;
      document.getElementById('inv-modal-cust').innerText = inv.customer_name;
      document.getElementById('inv-modal-phone').innerText = inv.customer_phone || 'Mua tại quầy';
      document.getElementById('inv-modal-staff').innerText = inv.staff_name;
      document.getElementById('inv-modal-paymethod').innerText = inv.payment_method;
      document.getElementById('inv-modal-total').innerText = this.formatCurrency(inv.total_amount);
      document.getElementById('inv-modal-status').innerText = inv.status === 'paid' ? 'Đã thanh toán' : (inv.status === 'has_return' ? 'Có đổi trả' : 'Đã hủy');

      const tbody = document.getElementById('inv-modal-items-body');
      tbody.innerHTML = inv.details.map(it => `
        <tr>
          <td class="py-1">
            <div class="font-bold">${it.model_name}</div>
            <div class="text-[10px] text-slate-500">${it.variant_id} (${it.size}, ${it.color})</div>
          </td>
          <td class="py-1 text-center font-bold">${it.quantity}</td>
          <td class="py-1 text-right">${this.formatCurrency(it.unit_price)}</td>
          <td class="py-1 text-right font-bold">${this.formatCurrency(it.total_price)}</td>
        </tr>
      `).join('');

      // Render barcode for invoice
      JsBarcode("#inv-barcode", inv.invoice_id, {
        format: "CODE128",
        height: 36,
        displayValue: true,
        fontSize: 12
      });

      this.openModal('modal-invoice-detail');
    } catch (e) {
      console.error(e);
    }
  },

  printInvoiceModal: function() {
    const printArea = document.getElementById('print-area');
    const invoiceContent = document.getElementById('invoice-printable').innerHTML;
    printArea.innerHTML = `<div style="max-width: 480px; margin: 0 auto;">${invoiceContent}</div>`;
    printArea.classList.remove('hidden');
    window.print();
    printArea.classList.add('hidden');
  },

  // ==============================================================
  // 4. RETURNS (ĐỔI - TRẢ HÀNG 7 NGÀY)
  // ==============================================================
  loadReturns: async function() {
    this.returns = await this.api('/api/returns');
    const tbody = document.getElementById('returns-table-body');
    if (this.returns.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11" class="py-8 text-center text-slate-400">Chưa có phiếu đổi trả nào.</td></tr>';
      return;
    }

    tbody.innerHTML = this.returns.map(rt => `
      <tr class="hover:bg-slate-50 transition text-xs">
        <td class="py-3 px-4 font-mono font-bold text-amber-700">${rt.return_id}</td>
        <td class="py-3 px-4 font-mono font-medium text-indigo-600">${rt.invoice_id}</td>
        <td class="py-3 px-4 font-semibold text-slate-800">${rt.customer_name || 'Khách vãng lai'}</td>
        <td class="py-3 px-4 font-medium">${rt.model_name} <span class="text-slate-400">(${rt.size}, ${rt.color})</span></td>
        <td class="py-3 px-4 text-center font-bold">${rt.quantity}</td>
        <td class="py-3 px-4 text-center">
          <span class="px-2 py-0.5 rounded text-[11px] font-bold ${rt.return_type === 'refund' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-700'}">
            ${rt.return_type === 'refund' ? 'Trả hoàn tiền' : 'Đổi sản phẩm'}
          </span>
        </td>
        <td class="py-3 px-4 text-slate-600 max-w-xs truncate" title="${rt.reason}">${rt.reason}</td>
        <td class="py-3 px-4 text-right font-bold text-slate-900">${rt.refund_amount ? this.formatCurrency(rt.refund_amount) : '0 ₫'}</td>
        <td class="py-3 px-4 text-slate-500">${rt.return_date}</td>
        <td class="py-3 px-4 text-slate-600">${rt.staff_name}</td>
        <td class="py-3 px-4 text-center">
          <button onclick="App.printReturnSlip('${rt.return_id}')" class="px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold text-xs">
            <i class="fa-solid fa-print"></i>
          </button>
        </td>
      </tr>
    `).join('');
  },

  openCreateReturnModal: function() {
    document.getElementById('return-invoice-input').value = '';
    document.getElementById('return-invoice-preview').classList.add('hidden');
    document.getElementById('return-product-select').innerHTML = '<option value="">-- Vui lòng kiểm tra hóa đơn trước --</option>';
    document.getElementById('return-reason').value = '';
    document.getElementById('return-qty').value = '1';
    this.openModal('modal-create-return');
  },

  lookupInvoiceForReturn: async function() {
    const invId = document.getElementById('return-invoice-input').value.trim().toUpperCase();
    if (!invId) {
      this.showToast('Vui lòng nhập mã hóa đơn cần đổi trả!', 'warning');
      return;
    }

    try {
      const inv = await this.api(`/api/invoices?id=${invId}`);
      const previewBox = document.getElementById('return-invoice-preview');

      // Check 7-day policy:
      const invDate = new Date(inv.invoice_date.replace(' ', 'T'));
      const now = new Date();
      const diffDays = Math.floor((now - invDate) / (1000 * 60 * 60 * 24));

      let alertHtml = '';
      const submitBtn = document.getElementById('return-submit-btn');

      if (diffDays > 7) {
        alertHtml = `
          <div class="bg-rose-50 text-rose-700 p-2.5 rounded border border-rose-200 font-bold mb-2">
            <i class="fa-solid fa-circle-exclamation mr-1"></i>Hóa đơn đã mua cách đây ${diffDays} ngày. Quá thời hạn 7 ngày cho phép đổi trả!
          </div>
        `;
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-50', 'cursor-not-allowed');
      } else {
        alertHtml = `
          <div class="bg-emerald-50 text-emerald-700 p-2.5 rounded border border-emerald-200 font-bold mb-2">
            <i class="fa-solid fa-circle-check mr-1"></i>Hóa đơn hợp lệ (${diffDays} ngày kể từ khi mua). Đủ điều kiện đổi trả trong 7 ngày.
          </div>
        `;
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
      }

      previewBox.innerHTML = `
        ${alertHtml}
        <div class="space-y-1">
          <div>Khách hàng: <strong>${inv.customer_name}</strong> (${inv.customer_phone || 'Khách vãng lai'})</div>
          <div>Ngày mua: <strong>${inv.invoice_date}</strong> | Tổng tiền: <strong>${this.formatCurrency(inv.total_amount)}</strong></div>
        </div>
      `;
      previewBox.classList.remove('hidden');

      // Populate product select with variants from invoice
      const prodSelect = document.getElementById('return-product-select');
      prodSelect.innerHTML = '<option value="">-- Chọn sản phẩm trong hóa đơn --</option>' + 
        inv.details.map(it => `
          <option value="${it.variant_id}" data-max-qty="${it.quantity}" data-price="${it.unit_price}">
            ${it.model_name} (Size: ${it.size}, Màu: ${it.color}) - Đã mua: ${it.quantity} cái - Đơn giá: ${this.formatCurrency(it.unit_price)}
          </option>
        `).join('');

    } catch (e) {
      console.error(e);
    }
  },

  onReturnProductChange: function() {
    const sel = document.getElementById('return-product-select');
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.dataset.maxQty) {
      const max = parseInt(opt.dataset.maxQty);
      const qtyInput = document.getElementById('return-qty');
      qtyInput.max = max;
      qtyInput.value = 1;
    }
  },

  submitReturn: async function(e) {
    e.preventDefault();
    const invoiceId = document.getElementById('return-invoice-input').value.trim().toUpperCase();
    const variantId = document.getElementById('return-product-select').value;
    const quantity = parseInt(document.getElementById('return-qty').value);
    const reason = document.getElementById('return-reason').value.trim();
    const returnType = document.getElementById('return-type-select').value;

    if (!variantId) {
      this.showToast('Vui lòng chọn sản phẩm cần đổi trả!', 'warning');
      return;
    }

    try {
      const payload = {
        invoice_id: invoiceId,
        variant_id: variantId,
        quantity: quantity,
        reason: reason,
        return_type: returnType,
        user_id: this.currentUser.user_id
      };

      const res = await this.api('/api/returns', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      this.showToast(`Lập phiếu đổi trả ${res.return_id} thành công! Số lượng tồn kho đã được hoàn lại.`, 'success');
      this.closeModal('modal-create-return');
      this.loadReturns();
    } catch (e) {
      console.error(e);
    }
  },

  printReturnSlip: function(returnId) {
    const ret = this.returns.find(r => r.return_id === returnId);
    if (!ret) return;

    const printArea = document.getElementById('print-area');
    printArea.innerHTML = `
      <div style="max-width: 480px; margin: 0 auto; font-family: monospace; font-size: 12px; line-height: 1.6; border: 1px solid #ccc; padding: 20px;">
        <div style="text-align: center; border-bottom: 1px dashed #999; padding-bottom: 10px;">
          <h2 style="margin: 0; font-size: 16px;">ÉLÉGANCE FASHION</h2>
          <h3 style="margin: 5px 0 0; font-size: 14px;">PHIẾU ĐỔI - TRẢ HÀNG (7 NGÀY)</h3>
          <p style="margin: 2px 0;">Mã phiếu: <strong>${ret.return_id}</strong></p>
        </div>
        <div style="padding: 10px 0; border-bottom: 1px dashed #999;">
          <div>Mã HĐ gốc: <strong>${ret.invoice_id}</strong></div>
          <div>Khách hàng: <strong>${ret.customer_name || 'Khách vãng lai'}</strong></div>
          <div>Sản phẩm: <strong>${ret.model_name} (Size ${ret.size}, Màu ${ret.color})</strong></div>
          <div>Số lượng: <strong>${ret.quantity}</strong></div>
          <div>Hình thức: <strong>${ret.return_type === 'refund' ? 'Trả hàng hoàn tiền' : 'Đổi sản phẩm'}</strong></div>
          <div>Lý do: ${ret.reason}</div>
          <div>Tiền hoàn lại: <strong>${ret.refund_amount ? this.formatCurrency(ret.refund_amount) : '0 ₫'}</strong></div>
          <div>Ngày xử lý: ${ret.return_date}</div>
          <div>Nhân viên xử lý: ${ret.staff_name}</div>
        </div>
        <div style="text-align: center; padding-top: 10px; font-size: 11px;">
          <p>Hàng hóa đã được kiểm tra nguyên tem mác và nhập lại kho an toàn.</p>
        </div>
      </div>
    `;
    printArea.classList.remove('hidden');
    window.print();
    printArea.classList.add('hidden');
  },

  // ==============================================================
  // 5. CUSTOMERS & VIP MEMBERSHIP CARDS
  // ==============================================================
  loadCustomers: async function() {
    const q = (document.getElementById('customer-search').value || '').trim();
    this.customers = await this.api(`/api/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`);

    const tbody = document.getElementById('customers-table-body');
    if (this.customers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-8 text-center text-slate-400">Không tìm thấy khách hàng nào.</td></tr>';
      return;
    }

    tbody.innerHTML = this.customers.map(c => {
      const isWalkIn = c.customer_id === 'KH000';
      const isInactive = c.status === 'inactive';

      return `
        <tr class="hover:bg-slate-50 transition text-xs ${isInactive ? 'opacity-60 bg-slate-50' : ''}">
          <td class="py-3 px-4 font-mono font-bold text-indigo-600">${c.customer_id}</td>
          <td class="py-3 px-4 font-bold text-slate-800">
            ${c.full_name}
            ${isWalkIn ? '<span class="ml-1 text-[10px] text-slate-400">(Mặc định)</span>' : ''}
          </td>
          <td class="py-3 px-4 font-medium text-slate-700">${c.phone}</td>
          <td class="py-3 px-4 text-slate-600">${c.gender || '-'}</td>
          <td class="py-3 px-4 text-slate-500">${c.dob || '-'}</td>
          <td class="py-3 px-4 text-slate-600 max-w-xs truncate" title="${c.address}">${c.address || '-'}</td>
          <td class="py-3 px-4 text-slate-500">${c.register_date}</td>
          <td class="py-3 px-4 text-center font-bold text-amber-600">${c.points} điểm</td>
          <td class="py-3 px-4 text-center">
            <span class="px-2 py-0.5 rounded text-[11px] font-semibold ${isInactive ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}">
              ${isInactive ? 'Ngừng hoạt động' : 'Hoạt động'}
            </span>
          </td>
          <td class="py-3 px-4 text-center">
            ${isWalkIn ? '<span class="text-slate-400">-</span>' : `
              <div class="flex items-center justify-center gap-1.5">
                <button onclick="App.showVipCardModal('${c.customer_id}')" class="px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold" title="In thẻ VIP">
                  <i class="fa-solid fa-id-card"></i> In Thẻ
                </button>
                <button onclick="App.editCustomer('${c.customer_id}')" class="p-1 rounded text-indigo-600 hover:bg-indigo-50" title="Sửa thông tin">
                  <i class="fa-solid fa-pen-to-square"></i>
                </button>
                <button onclick="App.deleteCustomer('${c.customer_id}')" class="p-1 rounded text-rose-600 hover:bg-rose-50" title="Xóa thẻ thành viên">
                  <i class="fa-solid fa-trash-can"></i>
                </button>
              </div>
            `}
          </td>
        </tr>
      `;
    }).join('');
  },

  openCreateCustomerModal: function() {
    document.getElementById('customer-modal-title').innerText = 'Đăng Ký Làm Thẻ Thành Viên Mới';
    document.getElementById('cust-form-id').value = '';
    document.getElementById('cust-form-name').value = '';
    document.getElementById('cust-form-phone').value = '';
    document.getElementById('cust-form-gender').value = 'Nam';
    document.getElementById('cust-form-dob').value = '';
    document.getElementById('cust-form-address').value = '';
    document.getElementById('cust-form-status-group').classList.add('hidden');
    this.openModal('customer-modal');
  },

  editCustomer: function(custId) {
    const c = this.customers.find(x => x.customer_id === custId);
    if (!c) return;

    document.getElementById('customer-modal-title').innerText = `Chỉnh Sửa Thông Tin Thẻ: ${c.customer_id}`;
    document.getElementById('cust-form-id').value = c.customer_id;
    document.getElementById('cust-form-name').value = c.full_name;
    document.getElementById('cust-form-phone').value = c.phone;
    document.getElementById('cust-form-gender').value = c.gender || 'Nam';
    document.getElementById('cust-form-dob').value = c.dob || '';
    document.getElementById('cust-form-address').value = c.address || '';
    document.getElementById('cust-form-status').value = c.status || 'active';
    document.getElementById('cust-form-status-group').classList.remove('hidden');
    this.openModal('customer-modal');
  },

  saveCustomer: async function(e) {
    e.preventDefault();
    const custId = document.getElementById('cust-form-id').value;
    const isEdit = !!custId;

    const payload = {
      customer_id: custId,
      full_name: document.getElementById('cust-form-name').value.trim(),
      phone: document.getElementById('cust-form-phone').value.trim(),
      gender: document.getElementById('cust-form-gender').value,
      dob: document.getElementById('cust-form-dob').value,
      address: document.getElementById('cust-form-address').value.trim(),
      status: document.getElementById('cust-form-status').value
    };

    try {
      if (isEdit) {
        await this.api('/api/customers', { method: 'PUT', body: JSON.stringify(payload) });
        this.showToast('Cập nhật thông tin thẻ thành viên thành công!', 'success');
      } else {
        const res = await this.api('/api/customers', { method: 'POST', body: JSON.stringify(payload) });
        this.showToast(`Đăng ký thẻ thành viên ${res.customer_id} thành công!`, 'success');
        this.closeModal('customer-modal');
        this.loadCustomers();
        // Prompt to print card immediately
        this.showVipCardModal(res.customer_id);
        return;
      }

      this.closeModal('customer-modal');
      this.loadCustomers();
    } catch (e) {
      console.error(e);
    }
  },

  deleteCustomer: async function(custId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa thẻ thành viên ${custId}?`)) return;

    try {
      const res = await this.api(`/api/customers?id=${custId}`, { method: 'DELETE' });
      if (res.action === 'deactivated') {
        this.showToast(res.message, 'info');
      } else {
        this.showToast(res.message, 'success');
      }
      this.loadCustomers();
    } catch (e) {
      console.error(e);
    }
  },

  showVipCardModal: function(custId) {
    const c = this.customers.find(x => x.customer_id === custId);
    if (!c) return;

    document.getElementById('card-cust-id').innerText = c.customer_id;
    document.getElementById('card-cust-name').innerText = c.full_name.toUpperCase();
    document.getElementById('card-cust-points').innerText = `${c.points} điểm tích lũy`;

    let tier = 'MEMBER CARD';
    if (c.points >= 300) tier = 'DIAMOND VIP';
    else if (c.points >= 100) tier = 'GOLD VIP';
    else if (c.points >= 30) tier = 'SILVER VIP';

    document.getElementById('card-cust-tier').innerText = tier;

    // Render Barcode
    JsBarcode("#card-barcode", c.customer_id, {
      format: "CODE128",
      height: 40,
      displayValue: true,
      fontSize: 13
    });

    this.openModal('modal-vip-card');
  },

  printVipCard: function() {
    const printArea = document.getElementById('print-area');
    const cardHtml = document.getElementById('card-print-target').outerHTML;
    const barcodeHtml = document.getElementById('card-barcode').outerHTML;

    printArea.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; gap: 20px;">
        <h3 style="font-family: sans-serif; font-size: 16px; margin: 0;">THẺ THÀNH VIÊN ÉLÉGANCE FASHION</h3>
        ${cardHtml}
        <div style="text-align: center; margin-top: 15px;">
          ${barcodeHtml}
        </div>
      </div>
    `;
    printArea.classList.remove('hidden');
    window.print();
    printArea.classList.add('hidden');
  },

  // ==============================================================
  // 6. SHIRT MODELS & VARIANTS
  // ==============================================================
  loadModels: async function() {
    this.categories = await this.api('/api/categories');
    this.models = await this.api('/api/models');

    // Populate category filter
    const catSelect = document.getElementById('models-category-filter');
    catSelect.innerHTML = '<option value="">Tất cả danh mục</option>' + 
      this.categories.map(c => `<option value="${c.category_id}">${c.name}</option>`).join('');

    this.filterModels();
  },

  filterModels: function() {
    const q = (document.getElementById('models-search').value || '').toLowerCase().trim();
    const catId = document.getElementById('models-category-filter').value;

    const filtered = this.models.filter(m => {
      if (catId && m.category_id !== catId) return false;
      if (q) {
        const text = `${m.model_id} ${m.name} ${m.brand || ''} ${m.material || ''} ${m.category_name}`.toLowerCase();
        return text.includes(q);
      }
      return true;
    });

    const container = document.getElementById('models-container');
    if (filtered.length === 0) {
      container.innerHTML = '<div class="col-span-full py-12 text-center text-slate-400">Không tìm thấy mẫu áo nào.</div>';
      return;
    }

    container.innerHTML = filtered.map(m => {
      const isStopped = m.status === 'stopped';

      return `
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between ${isStopped ? 'opacity-60 bg-slate-50' : ''}">
          <div class="p-4">
            <div class="flex gap-4">
              <div class="w-24 h-28 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0">
                <img src="${m.image_url || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=300'}" alt="${m.name}" class="w-full h-full object-cover">
              </div>
              <div class="flex-1 overflow-hidden">
                <div class="flex items-center justify-between">
                  <span class="font-mono text-xs font-bold text-indigo-600">${m.model_id}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold ${isStopped ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}">
                    ${isStopped ? 'Ngừng kinh doanh' : 'Đang bán'}
                  </span>
                </div>
                <h4 class="font-bold text-slate-800 text-sm mt-1 truncate" title="${m.name}">${m.name}</h4>
                <p class="text-xs text-slate-500">${m.category_name} | ${m.brand || 'Boutique'}</p>
                
                <div class="mt-2 flex items-baseline gap-2">
                  <span class="font-extrabold text-indigo-600 text-sm">${this.formatCurrency(m.sale_price)}</span>
                  <span class="text-[11px] text-slate-400 line-through">Vốn: ${this.formatCurrency(m.import_price)}</span>
                </div>
              </div>
            </div>

            <!-- Variants List Badges -->
            <div class="mt-3 pt-3 border-t border-slate-100">
              <div class="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Biến thể (${m.variant_count} biến thể):</span>
                <span class="font-bold text-slate-800">Tổng tồn: ${m.total_stock}</span>
              </div>
              <div class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                ${m.variants.map(v => `
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border ${v.stock_quantity <= 0 ? 'bg-slate-100 text-slate-400 border-slate-200' : (v.stock_quantity < 5 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-indigo-50 text-indigo-800 border-indigo-200')}">
                    <strong>${v.size}</strong> - ${v.color}: <strong>${v.stock_quantity}</strong>
                  </span>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
            <button onclick="App.deleteModel('${m.model_id}')" class="text-rose-600 hover:text-rose-800 font-medium flex items-center gap-1">
              <i class="fa-solid fa-trash-can"></i> Xóa
            </button>
            <div class="flex gap-2">
              <button onclick="App.editModel('${m.model_id}')" class="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium">
                Sửa Mẫu
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  openCreateModelModal: function() {
    document.getElementById('model-modal-title').innerText = 'Thêm Mẫu Áo & Biến Thể Mới';
    document.getElementById('model-form-id').value = '';
    document.getElementById('model-form-name').value = '';
    document.getElementById('model-form-brand').value = '';
    document.getElementById('model-form-material').value = '';
    document.getElementById('model-form-style').value = '';
    document.getElementById('model-form-import-price').value = '';
    document.getElementById('model-form-sale-price').value = '';
    document.getElementById('model-form-image').value = '';
    document.getElementById('model-form-desc').value = '';

    // Populate category select
    const catSelect = document.getElementById('model-form-category');
    catSelect.innerHTML = this.categories.map(c => `<option value="${c.category_id}">${c.name}</option>`).join('');

    // Reset initial variants rows
    document.getElementById('initial-variants-section').classList.remove('hidden');
    const container = document.getElementById('initial-variants-container');
    container.innerHTML = '';
    this.addInitialVariantRow('M', 'Trắng', 10);
    this.addInitialVariantRow('L', 'Đen', 10);

    this.openModal('modal-shirt-model');
  },

  addInitialVariantRow: function(defaultSize = 'M', defaultColor = 'Trắng', defaultQty = 10) {
    const container = document.getElementById('initial-variants-container');
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 text-xs variant-row';
    row.innerHTML = `
      <select class="variant-size px-2 py-1.5 rounded border border-slate-200 font-bold">
        <option value="S" ${defaultSize === 'S' ? 'selected' : ''}>Size S</option>
        <option value="M" ${defaultSize === 'M' ? 'selected' : ''}>Size M</option>
        <option value="L" ${defaultSize === 'L' ? 'selected' : ''}>Size L</option>
        <option value="XL" ${defaultSize === 'XL' ? 'selected' : ''}>Size XL</option>
        <option value="XXL" ${defaultSize === 'XXL' ? 'selected' : ''}>Size XXL</option>
      </select>
      <input type="text" placeholder="Màu sắc (VD: Đen, Trắng, Be...)" value="${defaultColor}" class="variant-color flex-1 px-2 py-1.5 rounded border border-slate-200">
      <input type="number" min="0" placeholder="Tồn ban đầu" value="${defaultQty}" class="variant-stock w-24 px-2 py-1.5 rounded border border-slate-200 text-center">
      <button type="button" onclick="this.parentElement.remove()" class="p-1.5 text-rose-500 hover:text-rose-700">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    `;
    container.appendChild(row);
  },

  saveShirtModel: async function(e) {
    e.preventDefault();
    const modelId = document.getElementById('model-form-id').value;
    const isEdit = !!modelId;

    const payload = {
      model_id: modelId,
      name: document.getElementById('model-form-name').value.trim(),
      category_id: document.getElementById('model-form-category').value,
      brand: document.getElementById('model-form-brand').value.trim(),
      material: document.getElementById('model-form-material').value.trim(),
      style: document.getElementById('model-form-style').value.trim(),
      import_price: parseFloat(document.getElementById('model-form-import-price').value || 0),
      sale_price: parseFloat(document.getElementById('model-form-sale-price').value || 0),
      image_url: document.getElementById('model-form-image').value.trim(),
      description: document.getElementById('model-form-desc').value.trim()
    };

    if (!isEdit) {
      // Gather initial variants
      const rows = document.querySelectorAll('#initial-variants-container .variant-row');
      const variants = [];
      rows.forEach(r => {
        variants.push({
          size: r.querySelector('.variant-size').value,
          color: r.querySelector('.variant-color').value.trim() || 'Chuẩn',
          stock_quantity: parseInt(r.querySelector('.variant-stock').value || 0)
        });
      });
      payload.variants = variants;
    }

    try {
      if (isEdit) {
        await this.api('/api/models', { method: 'PUT', body: JSON.stringify(payload) });
        this.showToast('Cập nhật mẫu áo thành công!', 'success');
      } else {
        const res = await this.api('/api/models', { method: 'POST', body: JSON.stringify(payload) });
        this.showToast(`Thêm mới mẫu áo ${res.model_id} thành công!`, 'success');
      }

      this.closeModal('modal-shirt-model');
      this.loadModels();
    } catch (e) {
      console.error(e);
    }
  },

  editModel: function(modelId) {
    const m = this.models.find(x => x.model_id === modelId);
    if (!m) return;

    document.getElementById('model-modal-title').innerText = `Chỉnh Sửa Mẫu Áo: ${m.model_id}`;
    document.getElementById('model-form-id').value = m.model_id;
    document.getElementById('model-form-name').value = m.name;
    document.getElementById('model-form-category').value = m.category_id;
    document.getElementById('model-form-brand').value = m.brand || '';
    document.getElementById('model-form-material').value = m.material || '';
    document.getElementById('model-form-style').value = m.style || '';
    document.getElementById('model-form-import-price').value = m.import_price;
    document.getElementById('model-form-sale-price').value = m.sale_price;
    document.getElementById('model-form-image').value = m.image_url || '';
    document.getElementById('model-form-desc').value = m.description || '';

    // Hide initial variants for existing model
    document.getElementById('initial-variants-section').classList.add('hidden');
    this.openModal('modal-shirt-model');
  },

  deleteModel: async function(modelId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa mẫu áo ${modelId}?`)) return;

    try {
      const res = await this.api(`/api/models?id=${modelId}`, { method: 'DELETE' });
      if (res.action === 'stopped') {
        this.showToast(res.message, 'info');
      } else {
        this.showToast(res.message, 'success');
      }
      this.loadModels();
    } catch (e) {
      console.error(e);
    }
  },

  // ==============================================================
  // 7. CATEGORIES
  // ==============================================================
  loadCategories: async function() {
    this.categories = await this.api('/api/categories');
    const tbody = document.getElementById('categories-table-body');

    tbody.innerHTML = this.categories.map(c => `
      <tr class="hover:bg-slate-50 transition text-xs">
        <td class="py-3 px-4 font-mono font-bold text-indigo-600">${c.category_id}</td>
        <td class="py-3 px-4 font-bold text-slate-800">${c.name}</td>
        <td class="py-3 px-4 text-slate-500 max-w-sm truncate">${c.description || '-'}</td>
        <td class="py-3 px-4 text-center">
          <span class="px-2 py-0.5 rounded-full text-xs font-bold ${c.model_count > 0 ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'}">
            ${c.model_count} mẫu
          </span>
        </td>
        <td class="py-3 px-4 text-center">
          <div class="flex items-center justify-center gap-2">
            <button onclick="App.editCategory('${c.category_id}')" class="p-1 rounded text-indigo-600 hover:bg-indigo-50" title="Sửa">
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button onclick="App.deleteCategory('${c.category_id}')" class="p-1 rounded text-rose-600 hover:bg-rose-50" title="Xóa">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  openCreateCategoryModal: function() {
    document.getElementById('category-modal-title').innerText = 'Thêm Danh Mục Mới';
    document.getElementById('cat-form-id').value = '';
    document.getElementById('cat-form-code').value = '';
    document.getElementById('cat-form-name').value = '';
    document.getElementById('cat-form-desc').value = '';
    this.openModal('modal-category');
  },

  editCategory: function(catId) {
    const c = this.categories.find(x => x.category_id === catId);
    if (!c) return;

    document.getElementById('category-modal-title').innerText = `Chỉnh Sửa Danh Mục: ${c.category_id}`;
    document.getElementById('cat-form-id').value = c.category_id;
    document.getElementById('cat-form-code').value = c.category_id;
    document.getElementById('cat-form-code').disabled = true;
    document.getElementById('cat-form-name').value = c.name;
    document.getElementById('cat-form-desc').value = c.description || '';
    this.openModal('modal-category');
  },

  saveCategory: async function(e) {
    e.preventDefault();
    const catId = document.getElementById('cat-form-id').value;
    const isEdit = !!catId;

    const payload = {
      category_id: catId || document.getElementById('cat-form-code').value.trim().toUpperCase(),
      name: document.getElementById('cat-form-name').value.trim(),
      description: document.getElementById('cat-form-desc').value.trim()
    };

    try {
      if (isEdit) {
        await this.api('/api/categories', { method: 'PUT', body: JSON.stringify(payload) });
        this.showToast('Cập nhật danh mục thành công!', 'success');
      } else {
        await this.api('/api/categories', { method: 'POST', body: JSON.stringify(payload) });
        this.showToast('Thêm danh mục mới thành công!', 'success');
      }
      this.closeModal('modal-category');
      this.loadCategories();
    } catch (e) {
      console.error(e);
    }
  },

  deleteCategory: async function(catId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa danh mục ${catId}?`)) return;

    try {
      const res = await this.api(`/api/categories?id=${catId}`, { method: 'DELETE' });
      this.showToast(res.message, 'success');
      this.loadCategories();
    } catch (e) {
      console.error(e);
    }
  },

  // ==============================================================
  // 8. SUPPLIERS
  // ==============================================================
  loadSuppliers: async function() {
    this.suppliers = await this.api('/api/suppliers');
    const tbody = document.getElementById('suppliers-table-body');

    tbody.innerHTML = this.suppliers.map(s => `
      <tr class="hover:bg-slate-50 transition text-xs">
        <td class="py-3 px-4 font-mono font-bold text-indigo-600">${s.supplier_id}</td>
        <td class="py-3 px-4 font-bold text-slate-800">${s.name}</td>
        <td class="py-3 px-4 text-slate-600 font-medium">${s.phone || '-'}</td>
        <td class="py-3 px-4 text-slate-500">${s.email || '-'}</td>
        <td class="py-3 px-4 text-slate-600 max-w-xs truncate">${s.address || '-'}</td>
        <td class="py-3 px-4 text-center font-bold text-slate-700">${s.import_count} phiếu</td>
        <td class="py-3 px-4 text-right font-bold text-cyan-600">${this.formatCurrency(s.total_import_value)}</td>
        <td class="py-3 px-4 text-center">
          <div class="flex items-center justify-center gap-2">
            <button onclick="App.editSupplier('${s.supplier_id}')" class="p-1 rounded text-indigo-600 hover:bg-indigo-50" title="Sửa">
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button onclick="App.deleteSupplier('${s.supplier_id}')" class="p-1 rounded text-rose-600 hover:bg-rose-50" title="Xóa">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  openCreateSupplierModal: function() {
    document.getElementById('supplier-modal-title').innerText = 'Thêm Nhà Cung Cấp Mới';
    document.getElementById('sup-form-id').value = '';
    document.getElementById('sup-form-name').value = '';
    document.getElementById('sup-form-phone').value = '';
    document.getElementById('sup-form-email').value = '';
    document.getElementById('sup-form-address').value = '';
    this.openModal('modal-supplier');
  },

  editSupplier: function(supId) {
    const s = this.suppliers.find(x => x.supplier_id === supId);
    if (!s) return;

    document.getElementById('supplier-modal-title').innerText = `Chỉnh Sửa Nhà Cung Cấp: ${s.supplier_id}`;
    document.getElementById('sup-form-id').value = s.supplier_id;
    document.getElementById('sup-form-name').value = s.name;
    document.getElementById('sup-form-phone').value = s.phone || '';
    document.getElementById('sup-form-email').value = s.email || '';
    document.getElementById('sup-form-address').value = s.address || '';
    this.openModal('modal-supplier');
  },

  saveSupplier: async function(e) {
    e.preventDefault();
    const supId = document.getElementById('sup-form-id').value;
    const isEdit = !!supId;

    const payload = {
      supplier_id: supId,
      name: document.getElementById('sup-form-name').value.trim(),
      phone: document.getElementById('sup-form-phone').value.trim(),
      email: document.getElementById('sup-form-email').value.trim(),
      address: document.getElementById('sup-form-address').value.trim()
    };

    try {
      if (isEdit) {
        await this.api('/api/suppliers', { method: 'PUT', body: JSON.stringify(payload) });
        this.showToast('Cập nhật nhà cung cấp thành công!', 'success');
      } else {
        await this.api('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) });
        this.showToast('Thêm nhà cung cấp mới thành công!', 'success');
      }
      this.closeModal('modal-supplier');
      this.loadSuppliers();
    } catch (e) {
      console.error(e);
    }
  },

  deleteSupplier: async function(supId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa nhà cung cấp ${supId}?`)) return;

    try {
      const res = await this.api(`/api/suppliers?id=${supId}`, { method: 'DELETE' });
      this.showToast(res.message, 'success');
      this.loadSuppliers();
    } catch (e) {
      console.error(e);
    }
  },

  // ==============================================================
  // 9. IMPORTS (NHẬP HÀNG)
  // ==============================================================
  loadImports: async function() {
    this.imports = await this.api('/api/imports');
    const tbody = document.getElementById('imports-table-body');

    if (this.imports.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-400">Chưa có phiếu nhập hàng nào.</td></tr>';
      return;
    }

    tbody.innerHTML = this.imports.map(imp => `
      <tr class="hover:bg-slate-50 transition text-xs">
        <td class="py-3 px-4 font-mono font-bold text-cyan-700">${imp.receipt_id}</td>
        <td class="py-3 px-4 font-bold text-slate-800">${imp.supplier_name}</td>
        <td class="py-3 px-4 text-slate-600">${imp.staff_name}</td>
        <td class="py-3 px-4 text-slate-500">${imp.import_date}</td>
        <td class="py-3 px-4 text-center font-bold text-slate-700">${imp.details.length} loại</td>
        <td class="py-3 px-4 text-right font-extrabold text-cyan-600">${this.formatCurrency(imp.total_amount)}</td>
        <td class="py-3 px-4 text-center">
          <button onclick="App.printImportOrder('${imp.receipt_id}')" class="px-2.5 py-1 rounded bg-cyan-50 text-cyan-700 hover:bg-cyan-100 font-semibold text-xs">
            <i class="fa-solid fa-print mr-1"></i>In Phiếu
          </button>
        </td>
      </tr>
    `).join('');
  },

  openCreateImportModal: async function() {
    this.suppliers = await this.api('/api/suppliers');
    this.variants = await this.api('/api/variants');

    const supSelect = document.getElementById('import-supplier-select');
    supSelect.innerHTML = '<option value="">-- Chọn Nhà Cung Cấp --</option>' + 
      this.suppliers.map(s => `<option value="${s.supplier_id}">${s.name} (${s.phone})</option>`).join('');

    const tbody = document.getElementById('import-items-tbody');
    tbody.innerHTML = '';
    this.addImportItemRow();

    document.getElementById('import-total-display').innerText = '0 ₫';
    this.openModal('modal-create-import');
  },

  addImportItemRow: function() {
    const tbody = document.getElementById('import-items-tbody');
    const tr = document.createElement('tr');
    tr.className = 'import-item-row hover:bg-slate-50';

    tr.innerHTML = `
      <td class="py-2 px-3">
        <select class="import-variant-select w-full px-2 py-1.5 rounded border border-slate-200 text-xs" onchange="App.onImportVariantChange(this)">
          <option value="">-- Chọn sản phẩm biến thể --</option>
          ${this.variants.map(v => `
            <option value="${v.variant_id}" data-cost="${v.import_price}">
              ${v.model_name} (Size: ${v.size} - Màu: ${v.color}) - Tồn: ${v.stock_quantity}
            </option>
          `).join('')}
        </select>
      </td>
      <td class="py-2 px-3 text-center">
        <input type="number" min="1" value="10" class="import-qty w-20 px-2 py-1.5 rounded border border-slate-200 text-center text-xs" oninput="App.calcImportTotal()">
      </td>
      <td class="py-2 px-3 text-right">
        <input type="number" min="0" value="100000" class="import-price w-28 px-2 py-1.5 rounded border border-slate-200 text-right text-xs" oninput="App.calcImportTotal()">
      </td>
      <td class="py-2 px-3 text-right font-bold text-slate-800 import-row-total text-xs">
        1.000.000 ₫
      </td>
      <td class="py-2 px-2 text-center">
        <button type="button" onclick="this.closest('tr').remove(); App.calcImportTotal();" class="text-rose-500 hover:text-rose-700 p-1">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
    this.calcImportTotal();
  },

  onImportVariantChange: function(selectEl) {
    const opt = selectEl.options[selectEl.selectedIndex];
    const cost = opt.dataset.cost || 0;
    const row = selectEl.closest('tr');
    row.querySelector('.import-price').value = cost;
    this.calcImportTotal();
  },

  calcImportTotal: function() {
    let total = 0;
    document.querySelectorAll('.import-item-row').forEach(row => {
      const qty = parseInt(row.querySelector('.import-qty').value || 0);
      const price = parseFloat(row.querySelector('.import-price').value || 0);
      const rowTotal = qty * price;
      row.querySelector('.import-row-total').innerText = App.formatCurrency(rowTotal);
      total += rowTotal;
    });
    document.getElementById('import-total-display').innerText = App.formatCurrency(total);
  },

  submitImport: async function(e) {
    e.preventDefault();
    const supId = document.getElementById('import-supplier-select').value;
    if (!supId) {
      this.showToast('Vui lòng chọn nhà cung cấp!', 'warning');
      return;
    }

    const items = [];
    document.querySelectorAll('.import-item-row').forEach(row => {
      const vId = row.querySelector('.import-variant-select').value;
      const qty = parseInt(row.querySelector('.import-qty').value || 0);
      const price = parseFloat(row.querySelector('.import-price').value || 0);
      if (vId && qty > 0) {
        items.push({ variant_id: vId, quantity: qty, import_price: price });
      }
    });

    if (items.length === 0) {
      this.showToast('Vui lòng nhập ít nhất 1 sản phẩm!', 'warning');
      return;
    }

    try {
      const payload = {
        supplier_id: supId,
        user_id: this.currentUser.user_id,
        items: items
      };

      const res = await this.api('/api/imports', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      this.showToast(`Lập phiếu nhập ${res.receipt_id} thành công! Số lượng tồn kho đã được tự động cộng thêm.`, 'success');
      this.closeModal('modal-create-import');
      this.loadImports();
    } catch (e) {
      console.error(e);
    }
  },

  printImportOrder: function(receiptId) {
    const imp = this.imports.find(i => i.receipt_id === receiptId);
    if (!imp) return;

    const printArea = document.getElementById('print-area');
    printArea.innerHTML = `
      <div style="max-width: 600px; margin: 0 auto; font-family: monospace; font-size: 12px; line-height: 1.6; border: 1px solid #ccc; padding: 25px;">
        <div style="text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px;">
          <h2 style="margin: 0; font-size: 18px;">ÉLÉGANCE FASHION STORE</h2>
          <h3 style="margin: 5px 0 0; font-size: 15px;">PHIẾU NHẬP KHO HÀNG HÓA</h3>
          <p style="margin: 2px 0;">Mã phiếu: <strong>${imp.receipt_id}</strong> - Ngày nhập: ${imp.import_date}</p>
        </div>
        <div style="padding: 10px 0; border-bottom: 1px dashed #999;">
          <div>Nhà cung cấp: <strong>${imp.supplier_name}</strong></div>
          <div>Nhân viên phụ trách nhập: <strong>${imp.staff_name}</strong></div>
        </div>
        <table style="width: 100%; text-align: left; margin-top: 10px; border-collapse: collapse;">
          <thead>
            <tr style="border-bottom: 1px solid #333;">
              <th style="padding: 5px 0;">Sản phẩm</th>
              <th style="padding: 5px 0; text-align: center;">SL</th>
              <th style="padding: 5px 0; text-align: right;">Giá nhập</th>
              <th style="padding: 5px 0; text-align: right;">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            ${imp.details.map(d => `
              <tr style="border-bottom: 1px dashed #ddd;">
                <td style="padding: 5px 0;">${d.model_name} (${d.size} - ${d.color})</td>
                <td style="padding: 5px 0; text-align: center; font-weight: bold;">${d.quantity}</td>
                <td style="padding: 5px 0; text-align: right;">${this.formatCurrency(d.import_price)}</td>
                <td style="padding: 5px 0; text-align: right; font-weight: bold;">${this.formatCurrency(d.quantity * d.import_price)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <div style="text-align: right; padding-top: 15px; font-size: 14px; font-weight: bold;">
          TỔNG TIỀN NHẬP KHO: ${this.formatCurrency(imp.total_amount)}
        </div>
        <div style="display: flex; justify-content: space-between; margin-top: 30px; text-align: center;">
          <div>
            <strong>Người giao hàng</strong><br><br><br>(Ký, họ tên)
          </div>
          <div>
            <strong>Thủ kho nhận hàng</strong><br><br><br>(Ký, họ tên)
          </div>
        </div>
      </div>
    `;
    printArea.classList.remove('hidden');
    window.print();
    printArea.classList.add('hidden');
  },

  // ==============================================================
  // 10. REPORTS
  // ==============================================================
  loadReports: async function() {
    const period = document.getElementById('report-period').value;
    const data = await this.api(`/api/reports?period=${period}`);

    // 1. Top Bestsellers
    const bsBody = document.getElementById('reports-bestsellers-body');
    bsBody.innerHTML = data.bestsellers.length ? data.bestsellers.map(b => `
      <tr class="hover:bg-slate-50 text-xs">
        <td class="py-2.5 px-3 font-bold text-slate-800">${b.name}</td>
        <td class="py-2.5 px-3 text-slate-500">${b.brand || '-'}</td>
        <td class="py-2.5 px-3 text-right font-extrabold text-indigo-600">${b.total_sold} áo</td>
        <td class="py-2.5 px-3 text-right font-bold text-slate-900">${this.formatCurrency(b.total_revenue)}</td>
      </tr>
    `).join('') : '<tr><td colspan="4" class="py-6 text-center text-slate-400">Chưa có giao dịch bán hàng</td></tr>';

    // 2. Revenue Chart
    this.renderReportsRevenueChart(data.revenue_chart);

    // 3. Low stock (< 5)
    const lsBody = document.getElementById('reports-lowstock-body');
    lsBody.innerHTML = data.low_stock.length ? data.low_stock.map(l => `
      <tr class="hover:bg-slate-50 text-xs">
        <td class="py-2.5 px-3 font-mono font-bold text-slate-600">${l.variant_id}</td>
        <td class="py-2.5 px-3 font-medium text-slate-800">${l.model_name}</td>
        <td class="py-2.5 px-3 text-center">${l.size} - ${l.color}</td>
        <td class="py-2.5 px-3 text-center">
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white">${l.stock_quantity}</span>
        </td>
      </tr>
    `).join('') : '<tr><td colspan="4" class="py-6 text-center text-emerald-600 font-medium">Tất cả sản phẩm đều đủ tồn kho an toàn!</td></tr>';

    // 4. Slow moving items
    const smBody = document.getElementById('reports-slowmoving-body');
    smBody.innerHTML = data.slow_moving.length ? data.slow_moving.map(s => `
      <tr class="hover:bg-slate-50 text-xs">
        <td class="py-2.5 px-3 font-mono font-bold text-slate-600">${s.variant_id}</td>
        <td class="py-2.5 px-3 font-medium text-slate-800">${s.model_name}</td>
        <td class="py-2.5 px-3 text-center font-bold text-slate-700">${s.stock_quantity}</td>
        <td class="py-2.5 px-3 text-center text-slate-400">${s.import_date}</td>
        <td class="py-2.5 px-3 text-right font-medium text-slate-600">${s.sold_count} áo</td>
      </tr>
    `).join('') : '<tr><td colspan="5" class="py-6 text-center text-slate-400">Không có dữ liệu tồn lâu</td></tr>';

    // 5. Top Customers
    const tcBody = document.getElementById('reports-topcustomers-body');
    tcBody.innerHTML = data.top_customers.length ? data.top_customers.map(c => `
      <tr class="hover:bg-slate-50 text-xs">
        <td class="py-2.5 px-3 font-bold text-slate-800">${c.full_name}</td>
        <td class="py-2.5 px-3 text-slate-600">${c.phone}</td>
        <td class="py-2.5 px-3 text-center font-semibold text-slate-700">${c.order_count} HĐ</td>
        <td class="py-2.5 px-3 text-center font-bold text-amber-600">${c.points} điểm</td>
        <td class="py-2.5 px-3 text-right font-extrabold text-indigo-600">${this.formatCurrency(c.total_spent)}</td>
      </tr>
    `).join('') : '<tr><td colspan="5" class="py-6 text-center text-slate-400">Chưa có khách hàng phát sinh đơn</td></tr>';

    // 6. Supplier Stats
    const spBody = document.getElementById('reports-suppliers-body');
    spBody.innerHTML = data.supplier_stats.length ? data.supplier_stats.map(s => `
      <tr class="hover:bg-slate-50 text-xs">
        <td class="py-2.5 px-3 font-bold text-slate-800">${s.name}</td>
        <td class="py-2.5 px-3 text-slate-600">${s.phone || '-'}</td>
        <td class="py-2.5 px-3 text-center font-bold text-slate-700">${s.receipt_count} phiếu</td>
        <td class="py-2.5 px-3 text-right font-extrabold text-cyan-600">${this.formatCurrency(s.total_spent)}</td>
      </tr>
    `).join('') : '<tr><td colspan="4" class="py-6 text-center text-slate-400">Chưa có dữ liệu nhà cung cấp</td></tr>';
  },

  renderReportsRevenueChart: function(data) {
    const ctx = document.getElementById('reportsRevenueChart');
    if (!window.Chart) return;
    if (!ctx) return;

    if (this.reportsChart) {
      this.reportsChart.destroy();
    }

    const labels = data.slice().reverse().map(d => d.date);
    const amounts = data.slice().reverse().map(d => d.daily_revenue);

    this.reportsChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['Hôm nay'],
        datasets: [{
          label: 'Doanh thu (VNĐ)',
          data: amounts.length ? amounts : [0],
          backgroundColor: '#10b981',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => `Doanh thu: ${this.formatCurrency(context.raw)}`
            }
          }
        }
      }
    });
  },

  // ==============================================================
  // 11. USERS & RBAC (ADMIN ONLY)
  // ==============================================================
  loadUsers: async function() {
    this.users = await this.api('/api/users');
    const tbody = document.getElementById('users-table-body');

    const roleMap = {
      admin: { name: 'Quản trị viên (Admin)', class: 'bg-indigo-100 text-indigo-800' },
      sales: { name: 'Nhân viên Bán hàng', class: 'bg-emerald-100 text-emerald-800' },
      warehouse: { name: 'Nhân viên Kho', class: 'bg-cyan-100 text-cyan-800' }
    };

    tbody.innerHTML = this.users.map(u => {
      const isLocked = u.status === 'locked';
      const roleBadge = roleMap[u.role] || { name: u.role, class: 'bg-slate-100' };

      return `
        <tr class="hover:bg-slate-50 transition text-xs ${isLocked ? 'opacity-60 bg-slate-50' : ''}">
          <td class="py-3 px-4 font-mono font-bold text-indigo-600">${u.user_id}</td>
          <td class="py-3 px-4 font-bold text-slate-800">@${u.username}</td>
          <td class="py-3 px-4 font-medium text-slate-800">${u.full_name}</td>
          <td class="py-3 px-4 text-slate-600">${u.gender || '-'}</td>
          <td class="py-3 px-4 text-slate-500">${u.dob || '-'}</td>
          <td class="py-3 px-4 text-slate-600">${u.phone || '-'}</td>
          <td class="py-3 px-4 text-center">
            <span class="px-2 py-0.5 rounded text-[11px] font-bold ${roleBadge.class}">${roleBadge.name}</span>
          </td>
          <td class="py-3 px-4 text-center">
            <span class="px-2 py-0.5 rounded text-[11px] font-semibold ${isLocked ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}">
              ${isLocked ? 'Đã khóa' : 'Hoạt động'}
            </span>
          </td>
          <td class="py-3 px-4 text-center">
            <div class="flex items-center justify-center gap-1.5">
              <button onclick="App.resetUserPassword('${u.user_id}')" class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold" title="Đặt lại mật khẩu">
                <i class="fa-solid fa-key"></i> Đặt lại MK
              </button>
              <button onclick="App.editUser('${u.user_id}')" class="p-1 rounded text-indigo-600 hover:bg-indigo-50" title="Sửa thông tin">
                <i class="fa-solid fa-pen-to-square"></i>
              </button>
              <button onclick="App.deleteUser('${u.user_id}')" class="p-1 rounded text-rose-600 hover:bg-rose-50" title="Khóa / Xóa">
                <i class="fa-solid fa-user-xmark"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  openCreateUserModal: function() {
    document.getElementById('user-modal-title').innerText = 'Thêm Nhân Viên & Cấp Quyền';
    document.getElementById('user-form-id').value = '';
    document.getElementById('user-form-username').value = '';
    document.getElementById('user-form-password').value = '';
    document.getElementById('user-form-password').required = true;
    document.getElementById('user-form-username').required = true;
    document.getElementById('user-auth-fields').classList.remove('hidden');
    document.getElementById('user-form-fullname').value = '';
    document.getElementById('user-form-role').value = 'sales';
    document.getElementById('user-form-phone').value = '';
    document.getElementById('user-form-gender').value = 'Nam';
    document.getElementById('user-form-dob').value = '';
    document.getElementById('user-status-group').classList.add('hidden');
    this.openModal('modal-user');
  },

  editUser: function(userId) {
    const u = this.users.find(x => x.user_id === userId);
    document.getElementById('user-form-password').required = false;
    document.getElementById('user-form-username').required = false;
    if (!u) return;

    document.getElementById('user-modal-title').innerText = `Chỉnh Sửa Nhân Viên: ${u.user_id}`;
    document.getElementById('user-form-id').value = u.user_id;
    document.getElementById('user-auth-fields').classList.add('hidden');
    document.getElementById('user-form-fullname').value = u.full_name;
    document.getElementById('user-form-role').value = u.role;
    document.getElementById('user-form-phone').value = u.phone || '';
    document.getElementById('user-form-gender').value = u.gender || 'Nam';
    document.getElementById('user-form-dob').value = u.dob || '';
    document.getElementById('user-form-status').value = u.status || 'active';
    document.getElementById('user-status-group').classList.remove('hidden');
    this.openModal('modal-user');
  },

  saveUser: async function(e) {
    e.preventDefault();
    const userId = document.getElementById('user-form-id').value;
    const isEdit = !!userId;

    const payload = {
      user_id: userId,
      username: document.getElementById('user-form-username').value.trim(),
      password: document.getElementById('user-form-password').value,
      full_name: document.getElementById('user-form-fullname').value.trim(),
      role: document.getElementById('user-form-role').value,
      phone: document.getElementById('user-form-phone').value.trim(),
      gender: document.getElementById('user-form-gender').value,
      dob: document.getElementById('user-form-dob').value,
      status: document.getElementById('user-form-status').value
    };

    try {
      if (isEdit) {
        await this.api('/api/users', { method: 'PUT', body: JSON.stringify(payload) });
        this.showToast('Cập nhật nhân viên thành công!', 'success');
      } else {
        await this.api('/api/users', { method: 'POST', body: JSON.stringify(payload) });
        this.showToast('Thêm nhân viên mới thành công!', 'success');
      }
      this.closeModal('modal-user');
      this.loadUsers();
    } catch (e) {
      console.error(e);
    }
  },

  deleteUser: async function(userId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa/khóa nhân viên ${userId}?`)) return;

    try {
      const res = await this.api(`/api/users?id=${userId}`, { method: 'DELETE' });
      this.showToast(res.message, 'info');
      this.loadUsers();
    } catch (e) {
      console.error(e);
    }
  },

  resetUserPassword: async function(userId) {
    const newPass = prompt(`Nhập mật khẩu mới cho nhân viên ${userId}:`, '');
    if (!newPass) return;

    try {
      await this.api('/api/users/reset-password', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, new_password: newPass })
      });
      this.showToast(`Đặt lại mật khẩu cho ${userId} thành công!`, 'success');
    } catch (e) {
      console.error(e);
    }
  },

  // ==============================================================
  // 12. AUTHENTICATION & LOGIN
  // ==============================================================
  handleLogin: async function(e) {
    e.preventDefault();
    const u = document.getElementById('login-username').value.trim();
    const p = document.getElementById('login-password').value;

    try {
      const res = await this.api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: u, password: p })
      });

      sessionStorage.setItem('token', res.token);
      this.startSession(res.user);
    } catch (e) {
      console.error(e);
    }
  },

  logout: async function() {
    try { await this.api('/api/auth/logout', {method:'POST'}); }
    catch { alert('Không xác nhận được đăng xuất trên máy chủ. Phiên trên trình duyệt sẽ bị xóa.'); }
    finally { sessionStorage.removeItem('token'); location.reload(); }
  },

  // ==============================================================
  // MODAL & UI UTILITIES
  // ==============================================================
  openModal: function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('active');
    }
  },

  closeModal: function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('active');
    }
  },

  showToast: function(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = {
      success: 'fa-circle-check text-emerald-500',
      error: 'fa-circle-xmark text-rose-500',
      warning: 'fa-triangle-exclamation text-amber-500',
      info: 'fa-circle-info text-blue-500'
    };

    toast.innerHTML = `
      <i class="fa-solid ${icons[type] || icons.info} text-lg"></i>
      <span class="flex-1"></span>
      <button onclick="this.parentElement.remove()" class="text-slate-400 hover:text-slate-600 text-sm">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;

    toast.querySelector('span').textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 4500);
  },

  formatCurrency: function(num) {
    if (num === undefined || num === null || isNaN(num)) return '0 ₫';
    return Number(num).toLocaleString('vi-VN') + ' ₫';
  },

  renderInvoiceStatusBadge: function(status) {
    if (status === 'paid') return '<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-700">Đã thanh toán</span>';
    if (status === 'has_return') return '<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800">Có đổi trả</span>';
    if (status === 'cancelled') return '<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-700">Đã hủy</span>';
    return `<span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">${status}</span>`;
  }
};

// Start application on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
