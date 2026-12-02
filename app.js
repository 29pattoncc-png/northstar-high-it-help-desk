(() => {
  const TECHNICIANS = window.HELPDESK_TECHNICIANS;
  const ticketList = document.querySelector("#ticket-list");
  const resultsLine = document.querySelector("#results-line");
  const dialog = document.querySelector("#ticket-dialog");
  const form = document.querySelector("#ticket-form");
  const formMessage = document.querySelector("#form-message");
  const submitButton = document.querySelector("#submit-ticket");
  const toast = document.querySelector("#toast");
  const resolutionDialog = document.querySelector("#resolution-dialog");
  const resolutionForm = document.querySelector("#resolution-form");
  const resolutionNotes = document.querySelector("#resolution-notes");
  const resolutionError = document.querySelector("#resolution-error");
  const roleButtons = Array.from(document.querySelectorAll("[data-role]"));
  const filterElements = ["search", "status", "category", "priority"].map((key) => ({
    key,
    element: document.querySelector(`#${key}-filter`),
  }));
  const ticketsUrl = "/api/tickets";
  const useLocalStorage = window.location.hostname.endsWith(".github.io")
    || window.location.protocol === "file:";
  const localTicketsKey = "northstar-helpdesk-tickets";
  let toastTimer;
  let currentTickets = [];
  let currentRole = window.localStorage.getItem("helpdesk-role") === "administrator" ? "administrator" : "user";
  let resolvingTicketId = null;

  function updateRoleView() {
    const isAdministrator = currentRole === "administrator";
    roleButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.role === currentRole));
    });
    document.querySelector("#header-note-text").textContent = isAdministrator
      ? "Administrator view · manage incoming requests"
      : "Submit a request or check ticket status";
    document.querySelector("#welcome-eyebrow").textContent = isAdministrator ? "ADMINISTRATOR" : "STAFF SUPPORT";
    document.querySelector("h1").textContent = isAdministrator
      ? "Support the school technology team."
      : "Good day. What can we help with?";
    document.querySelector("#welcome-copy").textContent = isAdministrator
      ? "Review incoming requests, assign technicians, and keep tickets moving toward resolution."
      : "Report a technology issue or check the status of a request. Our school technology team is ready to help.";
    document.querySelector("#dashboard-eyebrow").textContent = isAdministrator ? "SUPPORT OVERVIEW" : "REQUEST STATUS";
    document.querySelector("#dashboard-title").textContent = isAdministrator ? "Manage help desk tickets" : "Ticket status";
    document.querySelector("#stat-grid").hidden = !isAdministrator;
    document.querySelector("#new-ticket-button").hidden = isAdministrator;
    document.querySelector("#category-filter").hidden = !isAdministrator;
    document.querySelector("#priority-filter").hidden = !isAdministrator;
    const roleNotice = document.querySelector("#role-notice");
    roleNotice.hidden = isAdministrator;
    if (useLocalStorage) {
      roleNotice.textContent = "Tickets are saved only in this browser on this device. They are not shared with other users or devices.";
    }
    ticketList.innerHTML = currentTickets.length
      ? currentTickets.map(ticketMarkup).join("")
      : '<div class="empty-state">No tickets match those filters. Try another search or create a new request.</div>';
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  function updateStats(summary) {
    document.querySelector("#stat-all").textContent = summary.all;
    document.querySelector("#stat-open").textContent = summary.Open;
    document.querySelector("#stat-progress").textContent = summary["In Progress"];
    document.querySelector("#stat-resolved").textContent = summary.Resolved;
  }

  function ticketMarkup(ticket) {
    const statusClass = ticket.status.toLowerCase().replaceAll(" ", "-");
    const priorityClass = ticket.priority.toLowerCase();
    const technician = ticket.technician
      ? `<strong>${escapeHtml(ticket.technician)}</strong>`
      : "<strong>Unassigned</strong>";
    let controls = "";
    if (currentRole === "administrator" && ticket.status !== "Resolved") {
      const options = [
        `<option value="">Assign technician…</option>`,
        `<option value="__random__">Random technician</option>`,
        ...TECHNICIANS.map((name) =>
          `<option value="${escapeHtml(name)}"${ticket.technician === name ? " selected" : ""}>${escapeHtml(name)}</option>`
        ),
      ].join("");
      const nextStatus = ticket.status === "Open" ? "In Progress" : "Resolved";
      const actionLabel = nextStatus === "Resolved" ? "Resolve" : "Start work";
      controls = `<div class="ticket-controls">
        <label class="sr-only" for="assign-${ticket.id}">Assign ticket ${ticket.id}</label>
        <select id="assign-${ticket.id}" data-assignment="${ticket.id}">${options}</select>
        <button class="small-button" type="button" data-transition="${ticket.id}" data-next-status="${nextStatus}">${actionLabel}</button>
      </div>`;
    }

    return `<article class="ticket-card">
      <div class="ticket-main">
        <div>
          <div class="ticket-title-row">
            <span class="ticket-id">#${ticket.id}</span>
            <span class="ticket-status ${statusClass}">${escapeHtml(ticket.status)}</span>
            <h3>${escapeHtml(ticket.device)} · ${escapeHtml(ticket.category)}</h3>
            <span class="ticket-priority priority-${priorityClass}">${escapeHtml(ticket.priority)} priority</span>
          </div>
          <p class="ticket-description">${escapeHtml(ticket.description)}</p>
          <div class="ticket-meta">
            <span>Room <strong>${escapeHtml(ticket.room)}</strong></span>
            <span>Created <strong>${escapeHtml(formatDate(ticket.created_at))}</strong></span>
            <span>Updated <strong>${escapeHtml(formatDate(ticket.updated_at))}</strong></span>
          </div>
        </div>
        <div class="ticket-aside">
          <div class="technician">Technician ${technician}</div>
          ${controls}
        </div>
      </div>
      ${ticket.resolution_notes ? `<p class="resolution-notes"><strong>Resolution:</strong> ${escapeHtml(ticket.resolution_notes)}</p>` : ""}
    </article>`;
  }

  function getCurrentFilters() {
    return Object.fromEntries(filterElements.map(({ key, element }) => [key, element.value.trim()]));
  }

  function readLocalTickets() {
    const saved = window.localStorage.getItem(localTicketsKey);
    if (!saved) return [];
    const tickets = JSON.parse(saved);
    if (!Array.isArray(tickets)) throw new Error("Saved tickets could not be read.");
    return tickets;
  }

  function writeLocalTickets(tickets) {
    window.localStorage.setItem(localTicketsKey, JSON.stringify(tickets));
  }

  function getLocalTicketData(filters) {
    const tickets = readLocalTickets();
    const summary = { all: tickets.length, Open: 0, "In Progress": 0, Resolved: 0 };
    tickets.forEach((ticket) => {
      if (Object.hasOwn(summary, ticket.status)) summary[ticket.status] += 1;
    });
    const search = filters.search.toLowerCase();
    const filtered = tickets.filter((ticket) =>
      (!filters.status || ticket.status === filters.status)
      && (!filters.category || ticket.category === filters.category)
      && (!filters.priority || ticket.priority === filters.priority)
      && (!search || [ticket.id, ticket.room, ticket.device, ticket.description, ticket.technician]
        .some((value) => String(value ?? "").toLowerCase().includes(search)))
    ).sort((left, right) => right.created_at.localeCompare(left.created_at) || right.id - left.id);
    return { tickets: filtered, summary };
  }

  function createLocalTicket(data) {
    const tickets = readLocalTickets();
    const now = new Date().toISOString();
    const ticket = {
      ...data,
      id: tickets.reduce((highest, current) => Math.max(highest, current.id), 0) + 1,
      status: "Open",
      technician: null,
      resolution_notes: "",
      created_at: now,
      updated_at: now,
    };
    tickets.push(ticket);
    writeLocalTickets(tickets);
    return ticket;
  }

  function updateLocalTicket(ticketId, body) {
    const tickets = readLocalTickets();
    const ticket = tickets.find((item) => String(item.id) === String(ticketId));
    if (!ticket) throw new Error("Ticket not found.");
    if (body.assign_random) {
      ticket.technician = TECHNICIANS[Math.floor(Math.random() * TECHNICIANS.length)];
    } else if (Object.hasOwn(body, "technician")) {
      ticket.technician = body.technician;
    }
    if (body.status && body.status !== ticket.status) {
      const nextStatus = { Open: "In Progress", "In Progress": "Resolved" }[ticket.status];
      if (body.status !== nextStatus) throw new Error(`A ${ticket.status} ticket cannot move to ${body.status}.`);
      if (body.status === "Resolved" && !body.resolution_notes?.trim()) {
        throw new Error("Add resolution notes before resolving this ticket.");
      }
      ticket.status = body.status;
    }
    if (body.resolution_notes) ticket.resolution_notes = body.resolution_notes.trim();
    ticket.updated_at = new Date().toISOString();
    writeLocalTickets(tickets);
    return ticket;
  }

  async function loadTickets() {
    ticketList.setAttribute("aria-busy", "true");
    const query = new URLSearchParams(Object.entries(getCurrentFilters()).filter(([, value]) => value));
    try {
      let data;
      if (useLocalStorage) {
        data = getLocalTicketData(getCurrentFilters());
      } else {
        const response = await fetch(`${ticketsUrl}?${query.toString()}`, { headers: { Accept: "application/json" } });
        data = await response.json();
        if (!response.ok) throw new Error(data.error || "Tickets could not be loaded.");
      }
      currentTickets = data.tickets;
      ticketList.innerHTML = currentTickets.length
        ? currentTickets.map(ticketMarkup).join("")
        : '<div class="empty-state">No tickets match those filters. Try another search or create a new request.</div>';
      resultsLine.textContent = `${currentTickets.length} ${currentTickets.length === 1 ? "ticket" : "tickets"} shown`;
      updateStats(data.summary);
    } catch (error) {
      ticketList.innerHTML = `<div class="load-error">${escapeHtml(error.message)} <button class="small-button" type="button" id="retry-load">Try again</button></div>`;
      resultsLine.textContent = "";
      document.querySelector("#retry-load").addEventListener("click", loadTickets);
    } finally {
      ticketList.setAttribute("aria-busy", "false");
    }
  }

  async function sendUpdate(ticketId, body) {
    if (useLocalStorage) return updateLocalTicket(ticketId, body);
    const response = await fetch(`${ticketsUrl}/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      const details = data.errors ? Object.values(data.errors).join(" ") : data.error;
      throw new Error(details || "The ticket could not be updated.");
    }
    return data.ticket;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3500);
  }

  function clearFormErrors() {
    document.querySelectorAll(".field-error").forEach((element) => { element.textContent = ""; });
    form.querySelectorAll("[aria-invalid='true']").forEach((element) => element.removeAttribute("aria-invalid"));
    formMessage.hidden = true;
    formMessage.textContent = "";
  }

  function showFormErrors(errors) {
    clearFormErrors();
    let firstInvalid;
    Object.entries(errors).forEach(([field, message]) => {
      const input = form.elements.namedItem(field);
      const errorElement = document.querySelector(`#${field}-error`);
      if (input && errorElement) {
        input.setAttribute("aria-invalid", "true");
        errorElement.textContent = message;
        firstInvalid ||= input;
      } else {
        formMessage.textContent = message;
        formMessage.hidden = false;
      }
    });
    if (firstInvalid) firstInvalid.focus();
  }

  document.querySelector("#new-ticket-button").addEventListener("click", () => {
    clearFormErrors();
    dialog.showModal();
    document.querySelector("#room").focus();
  });
  document.querySelector("#close-dialog").addEventListener("click", () => dialog.close());
  document.querySelector("#cancel-dialog").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  roleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentRole = button.dataset.role;
      window.localStorage.setItem("helpdesk-role", currentRole);
      updateRoleView();
    });
  });

  document.querySelector("#close-resolution-dialog").addEventListener("click", () => resolutionDialog.close());
  document.querySelector("#cancel-resolution").addEventListener("click", () => resolutionDialog.close());
  resolutionDialog.addEventListener("click", (event) => {
    if (event.target === resolutionDialog) resolutionDialog.close();
  });
  resolutionDialog.addEventListener("close", () => {
    resolutionForm.reset();
    resolutionError.textContent = "";
    resolvingTicketId = null;
  });

  form.addEventListener("input", (event) => {
    if (event.target.matches("input, select, textarea")) {
      event.target.removeAttribute("aria-invalid");
      const errorElement = document.querySelector(`#${event.target.name}-error`);
      if (errorElement) errorElement.textContent = "";
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFormErrors();
    const data = Object.fromEntries(new FormData(form).entries());
    const localErrors = {};
    if (!data.room.trim()) localErrors.room = "Enter a room number or location.";
    else if (!/^[A-Za-z0-9][A-Za-z0-9 -]{0,29}$/.test(data.room.trim())) localErrors.room = "Use 1–30 letters, numbers, spaces, or hyphens for the room.";
    ["device", "category", "priority"].forEach((field) => {
      const options = Array.from(form.elements.namedItem(field).options);
      if (!options.some((option) => option.value && option.value === data[field])) {
        localErrors[field] = "Choose a valid option from the list.";
      }
    });
    if (!data.description.trim()) localErrors.description = "Describe the issue so the help desk can assist.";
    else if (data.description.trim().length > 2000) localErrors.description = "Description must be 2000 characters or fewer.";
    if (Object.keys(localErrors).length) {
      showFormErrors(localErrors);
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Submitting…";
    try {
      let ticket;
      if (useLocalStorage) {
        ticket = createLocalTicket(data);
      } else {
        const response = await fetch(ticketsUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(data),
        });
        const result = await response.json();
        if (!response.ok) {
          if (result.errors) showFormErrors(result.errors);
          else {
            formMessage.textContent = result.error || "Your request could not be submitted. Please try again.";
            formMessage.hidden = false;
          }
          return;
        }
        ticket = result.ticket;
      }
      form.reset();
      dialog.close();
      await loadTickets();
      showToast(`Request #${ticket.id} submitted successfully.`);
    } catch {
      formMessage.textContent = "We couldn’t connect to the help desk. Check your connection and try again.";
      formMessage.hidden = false;
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Submit request";
    }
  });

  let searchTimer;
  filterElements.forEach(({ key, element }) => {
    element.addEventListener(key === "search" ? "input" : "change", () => {
      if (key === "search") {
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(loadTickets, 250);
      } else {
        loadTickets();
      }
    });
  });

  ticketList.addEventListener("change", async (event) => {
    const select = event.target.closest("[data-assignment]");
    if (!select || !select.value) return;
    const ticketId = select.dataset.assignment;
    select.disabled = true;
    try {
      const update = select.value === "__random__"
        ? { assign_random: true }
        : { technician: select.value };
      const ticket = await sendUpdate(ticketId, update);
      await loadTickets();
      showToast(`Ticket #${ticket.id} assigned to ${ticket.technician}.`);
    } catch (error) {
      showToast(error.message);
      select.disabled = false;
    }
  });

  ticketList.addEventListener("click", async (event) => {
    if (currentRole !== "administrator") return;
    const button = event.target.closest("[data-transition]");
    if (!button) return;
    const ticketId = button.dataset.transition;
    const nextStatus = button.dataset.nextStatus;
    if (nextStatus === "Resolved") {
      resolvingTicketId = ticketId;
      resolutionError.textContent = "";
      resolutionForm.reset();
      resolutionDialog.showModal();
      resolutionNotes.focus();
      return;
    }
    button.disabled = true;
    try {
      const ticket = await sendUpdate(ticketId, { status: nextStatus });
      await loadTickets();
      showToast(`Ticket #${ticket.id} moved to ${ticket.status}.`);
    } catch (error) {
      showToast(error.message);
      button.disabled = false;
    }
  });

  resolutionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const notes = resolutionNotes.value.trim();
    if (!notes) {
      resolutionError.textContent = "Resolution notes are required.";
      resolutionNotes.focus();
      return;
    }
    if (notes.length > 2000 || !resolvingTicketId) return;
    const ticketId = resolvingTicketId;
    const submitResolution = document.querySelector("#submit-resolution");
    submitResolution.disabled = true;
    try {
      const ticket = await sendUpdate(ticketId, { status: "Resolved", resolution_notes: notes });
      resolutionDialog.close();
      await loadTickets();
      showToast(`Ticket #${ticket.id} moved to ${ticket.status}.`);
    } catch (error) {
      resolutionError.textContent = error.message;
    } finally {
      submitResolution.disabled = false;
    }
  });

  updateRoleView();
  loadTickets();
})();
