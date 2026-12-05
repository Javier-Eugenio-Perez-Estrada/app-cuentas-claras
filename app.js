// Cuentas Claras: proveedores, facturas y resumen de pagos.
(() => {
  const KEYS = { suppliers: 'cuentas-claras-proveedores-v1', invoices: 'cuentas-claras-facturas-v1' };
  const $ = (id) => document.getElementById(id);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isoToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const money = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
  const dateText = (value) => value ? new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)) : 'Sin fecha';
  const daysUntil = (value) => Math.floor((new Date(`${value}T00:00:00`) - today) / 86400000);
  const safe = (text) => String(text ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
  let suppliers = read(KEYS.suppliers);
  let invoices = read(KEYS.invoices);
  let currentFilter = 'active';
  let toastTimer;

  function save() {
    localStorage.setItem(KEYS.suppliers, JSON.stringify(suppliers));
    localStorage.setItem(KEYS.invoices, JSON.stringify(invoices));
  }

  function supplierFor(invoice) { return suppliers.find((item) => item.id === invoice.supplierId); }
  function isPaid(invoice) { return Boolean(invoice.paidAt); }
  function status(invoice) { return isPaid(invoice) ? 'paid' : daysUntil(invoice.dueDate) < 0 ? 'overdue' : 'pending'; }
  function showToast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 2300);
  }

  function renderSuppliers() {
    const list = $('supplierList');
    if (!suppliers.length) {
      list.innerHTML = '<div class="empty-state">Aún no hay proveedores.<br>Agrega uno para registrar facturas.</div>';
    } else {
      list.innerHTML = suppliers.map((supplier) => {
        const logo = supplier.logo ? `<img src="${supplier.logo}" alt="Logotipo de ${safe(supplier.name)}">` : safe(supplier.name.slice(0, 2).toUpperCase());
        const count = invoices.filter((invoice) => invoice.supplierId === supplier.id).length;
        return `<div class="supplier-item"><span class="supplier-logo">${logo}</span><span><span class="supplier-name">${safe(supplier.name)}</span><span class="supplier-meta">${count} ${count === 1 ? 'factura' : 'facturas'}</span></span></div>`;
      }).join('');
    }
    $('supplierSelect').innerHTML = '<option value="">Selecciona un proveedor</option>' + suppliers.map((supplier) => `<option value="${safe(supplier.id)}">${safe(supplier.name)}</option>`).join('');
    $('noSuppliersHint').hidden = suppliers.length > 0;
  }

  function renderSummary() {
    const pending = invoices.filter((invoice) => !isPaid(invoice));
    const overdue = pending.filter((invoice) => status(invoice) === 'overdue');
    const soon = pending.filter((invoice) => daysUntil(invoice.dueDate) >= 0 && daysUntil(invoice.dueDate) <= 7);
    const currentMonth = isoToday().slice(0, 7);
    const paid = invoices.filter((invoice) => invoice.paidAt?.slice(0, 7) === currentMonth);
    const sum = (items) => items.reduce((total, invoice) => total + Number(invoice.total), 0);
    $('pendingTotal').textContent = money(sum(pending));
    $('pendingCount').textContent = `${pending.length} ${pending.length === 1 ? 'factura' : 'facturas'} por pagar`;
    $('overdueTotal').textContent = money(sum(overdue));
    $('overdueCount').textContent = `${overdue.length} ${overdue.length === 1 ? 'factura vencida' : 'facturas vencidas'}`;
    $('soonTotal').textContent = money(sum(soon));
    $('soonCount').textContent = `${soon.length} ${soon.length === 1 ? 'factura próxima' : 'facturas próximas'}`;
    $('paidTotal').textContent = money(sum(paid));
    $('paidCount').textContent = `${paid.length} ${paid.length === 1 ? 'factura pagada' : 'facturas pagadas'} este mes`;
    $('activeBadge').textContent = pending.length;
    $('paidBadge').textContent = invoices.filter(isPaid).length;
  }

  function invoiceCard(invoice) {
    const supplier = supplierFor(invoice);
    const state = status(invoice);
    const day = daysUntil(invoice.dueDate);
    let dueClass = '';
    let dueHint = `Vence ${dateText(invoice.dueDate)}`;
    if (state === 'overdue') { dueClass = 'late'; dueHint = `Venció hace ${Math.abs(day)} ${Math.abs(day) === 1 ? 'día' : 'días'}`; }
    else if (state === 'pending' && day <= 7) { dueClass = 'soon'; dueHint = day === 0 ? 'Vence hoy' : `Vence en ${day} ${day === 1 ? 'día' : 'días'}`; }
    const action = isPaid(invoice)
      ? `<button class="reopen-button" data-reopen="${safe(invoice.id)}">Reabrir</button>`
      : `<button class="pay-button" data-paid="${safe(invoice.id)}">✓ Marcar pagada</button>`;
    return `<article class="invoice-row"><div class="invoice-main"><div class="invoice-folio">${safe(invoice.folio)}</div><div class="invoice-provider">${safe(supplier?.name || 'Proveedor eliminado')}</div></div><div class="invoice-description" title="${safe(invoice.description)}">${safe(invoice.description)}</div><div class="invoice-due ${dueClass}">${safe(dueHint)}<small>Factura ${dateText(invoice.invoiceDate)}</small></div><div class="invoice-amount">${money(invoice.total)}</div><div class="row-actions">${action}</div></article>`;
  }

  function renderInvoices() {
    const query = $('search').value.trim().toLocaleLowerCase('es-MX');
    let visible = invoices.filter((invoice) => {
      const state = status(invoice);
      const stateMatch = currentFilter === 'all' || (currentFilter === 'paid' ? state === 'paid' : state !== 'paid');
      const supplier = supplierFor(invoice)?.name || '';
      const searchMatch = !query || `${invoice.folio} ${invoice.description} ${supplier} ${invoice.sku || ''}`.toLocaleLowerCase('es-MX').includes(query);
      return stateMatch && searchMatch;
    });
    visible.sort((a, b) => {
      if (currentFilter === 'paid') return (b.paidAt || '').localeCompare(a.paidAt || '');
      const priority = (invoice) => status(invoice) === 'overdue' ? 0 : 1;
      return priority(a) - priority(b) || a.dueDate.localeCompare(b.dueDate);
    });
    $('invoiceList').innerHTML = visible.length ? visible.map(invoiceCard).join('') : '<div class="empty-state"><b>No hay facturas en esta vista.</b>Agrega una factura o ajusta la búsqueda.</div>';
  }

  function render() { renderSuppliers(); renderSummary(); renderInvoices(); }

  $('newSupplier').addEventListener('click', () => $('supplierDialog').showModal());
  $('supplierForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const supplierForm = event.currentTarget;
    const form = new FormData(supplierForm);
    const name = String(form.get('name')).trim();
    if (suppliers.some((item) => item.name.toLocaleLowerCase('es-MX') === name.toLocaleLowerCase('es-MX'))) {
      showToast('Ese proveedor ya está registrado');
      return;
    }
    const file = form.get('logo');
    const addSupplier = (logo) => {
      suppliers.push({ id: crypto.randomUUID(), name, logo });
      try { save(); } catch { suppliers.pop(); showToast('La imagen es muy grande; intenta con un logo más pequeño'); return; }
      supplierForm.reset();
      $('supplierDialog').close();
      render();
      showToast('Proveedor guardado');
    };
    if (file?.size) {
      if (file.size > 350000) { showToast('El logotipo debe pesar menos de 350 KB'); return; }
      const reader = new FileReader();
      reader.onload = () => addSupplier(reader.result);
      reader.onerror = () => showToast('No se pudo leer la imagen');
      reader.readAsDataURL(file);
    } else addSupplier('');
  });

  $('newInvoice').addEventListener('click', () => {
    $('invoiceForm').reset();
    $('invoiceForm').elements.invoiceDate.value = isoToday();
    $('invoiceForm').elements.taxRate.value = '16';
    $('invoiceDialogTitle').textContent = 'Nueva factura';
    $('invoiceDialog').showModal();
    if (!suppliers.length) showToast('Agrega un proveedor para asociarlo a la factura');
  });

  function updateTotal() {
    const form = $('invoiceForm').elements;
    const quantity = Number(form.quantity.value) || 0;
    const price = Number(form.unitPrice.value) || 0;
    const subtotal = Number(form.subtotal.value) || 0;
    const rate = Number(form.taxRate.value) || 0;
    let tax = form.taxAmount.value === '' ? subtotal * rate / 100 : Number(form.taxAmount.value);
    if (document.activeElement === form.subtotal || document.activeElement === form.quantity || document.activeElement === form.unitPrice || document.activeElement === form.taxRate) {
      if (form.quantity.value && form.unitPrice.value) {
        form.subtotal.value = (quantity * price).toFixed(2);
        tax = Number(form.subtotal.value) * rate / 100;
        form.taxAmount.value = tax.toFixed(2);
      } else if (form.subtotal.value && form.taxRate.value) form.taxAmount.value = tax.toFixed(2);
    }
    $('totalPreview').textContent = money((Number(form.subtotal.value) || 0) + (Number(form.taxAmount.value) || tax));
  }
  ['quantity', 'unitPrice', 'subtotal', 'taxRate', 'taxAmount'].forEach((name) => $('invoiceForm').elements[name].addEventListener('input', updateTotal));

  $('invoiceForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget.elements;
    const folio = form.folio.value.trim();
    if (invoices.some((invoice) => invoice.folio.toLocaleLowerCase('es-MX') === folio.toLocaleLowerCase('es-MX'))) {
      form.folio.setCustomValidity('Ese folio ya está registrado.'); form.folio.reportValidity(); form.folio.setCustomValidity(''); return;
    }
    if (form.dueDate.value < form.invoiceDate.value) {
      form.dueDate.setCustomValidity('El vencimiento no puede ser anterior a la fecha de factura.'); form.dueDate.reportValidity(); form.dueDate.setCustomValidity(''); return;
    }
    const subtotal = Number(form.subtotal.value);
    const rate = Number(form.taxRate.value);
    const tax = form.taxAmount.value === '' ? subtotal * rate / 100 : Number(form.taxAmount.value);
    invoices.push({ id: crypto.randomUUID(), supplierId: form.supplierId.value, folio, invoiceDate: form.invoiceDate.value, dueDate: form.dueDate.value, description: form.description.value.trim(), sku: form.sku.value.trim(), quantity: Number(form.quantity.value), unit: form.unit.value, unitPrice: Number(form.unitPrice.value), subtotal, taxRate: rate, taxAmount: tax, total: subtotal + tax, paidAt: null });
    try { save(); } catch { invoices.pop(); showToast('No se pudo guardar. Revisa el espacio disponible en el navegador.'); return; }
    $('invoiceDialog').close(); render(); showToast('Factura guardada');
  });

  $('invoiceList').addEventListener('click', (event) => {
    const payButton = event.target.closest('[data-paid]');
    const reopenButton = event.target.closest('[data-reopen]');
    if (payButton) {
      const invoice = invoices.find((item) => item.id === payButton.dataset.paid);
      if (invoice) invoice.paidAt = isoToday();
      save(); render(); showToast('Factura marcada como pagada');
    }
    if (reopenButton) {
      const invoice = invoices.find((item) => item.id === reopenButton.dataset.reopen);
      if (invoice) invoice.paidAt = null;
      save(); render(); showToast('Factura reabierta');
    }
  });

  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('.dialog').forEach((dialog) => dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); }));
  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
    currentFilter = tab.dataset.filter;
    document.querySelectorAll('.tab').forEach((item) => { item.classList.toggle('active', item === tab); item.setAttribute('aria-selected', item === tab ? 'true' : 'false'); });
    renderInvoices();
  }));
  $('search').addEventListener('input', renderInvoices);

  $('exportData').addEventListener('click', () => {
    const backup = { app: 'Cuentas Claras', version: 1, exportado: isoToday(), proveedores: suppliers, facturas: invoices };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    link.download = `cuentas-claras-respaldo-${isoToday()}.json`;
    link.click(); URL.revokeObjectURL(link.href); showToast('Respaldo descargado');
  });

  render();
})();
