(() => {
    "use strict";

    function setupNavigation() {
        const header = document.querySelector(".site-header");
        const toggle = header?.querySelector(".nav-toggle");
        const nav = toggle && document.getElementById(toggle.getAttribute("aria-controls"));
        if (!nav) return;

        const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
        const setOpen = (open) => {
            toggle.setAttribute("aria-expanded", String(open));
            header.classList.toggle("nav-open", open);
        };

        header.classList.add("nav-enhanced");
        setOpen(false);

        toggle.addEventListener("click", () => setOpen(!isOpen()));
        nav.addEventListener("click", (event) => {
            if (!isOpen() || !event.target.closest("a[href]")) return;
            setOpen(false);
        });

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || !isOpen()) return;
            setOpen(false);
            toggle.focus();
        });

        header.addEventListener("focusout", (event) => {
            if (isOpen() && event.relatedTarget && !header.contains(event.relatedTarget)) setOpen(false);
        });

        document.addEventListener("click", (event) => {
            if (isOpen() && !header.contains(event.target)) setOpen(false);
        });

        window.addEventListener("resize", () => {
            if (isOpen() && getComputedStyle(toggle).display === "none") setOpen(false);
        }, { passive: true });
    }

    function setupReveal() {
        const elements = [...document.querySelectorAll("[data-reveal]")];
        if (!elements.length || !("IntersectionObserver" in window)) return;

        const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const reveal = (element) => {
            element.classList.add("is-visible");
            observer.unobserve(element);
        };

        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) reveal(entry.target);
            });
        });

        function updateMotion() {
            document.documentElement.classList.toggle("has-reveal", !motion.matches);

            if (motion.matches) {
                observer.disconnect();
                return;
            }

            elements.forEach((element) => {
                if (!element.classList.contains("is-visible")) observer.observe(element);
            });
        }

        document.addEventListener("focusin", (event) => {
            if (motion.matches) return;

            let element = event.target.closest("[data-reveal]");
            while (element) {
                reveal(element);
                element = element.parentElement.closest("[data-reveal]");
            }
        });

        motion.addEventListener("change", updateMotion);
        updateMotion();
    }

    function setupFilters() {
        document.querySelectorAll("[data-filter-group]").forEach((group) => {
            const controls = group.querySelector("[data-filter-controls]");
            const buttons = [...(controls?.querySelectorAll("button[data-filter]") || [])];
            const items = [...group.querySelectorAll("[data-filter-item]")];
            const status = group.querySelector("[data-filter-status]");
            if (!buttons.length || !items.length) return;

            function filter(category) {
                let visible = 0;

                buttons.forEach((button) => {
                    button.setAttribute("aria-pressed", String(button.dataset.filter === category));
                });

                items.forEach((item) => {
                    const categories = item.dataset.filterItem.trim().split(/\s+/);
                    item.hidden = category !== "all" && !categories.includes(category);
                    if (!item.hidden) visible += 1;
                });

                if (status) status.textContent = visible === 1 ? "1 result" : `${visible} results`;
            }

            function openLinkedSetup() {
                const target = items.find(item => item.id && '#' + item.id === location.hash);
                if (!target) return;
                if (target.hidden) filter('all');
                target.open = true;
                target.scrollIntoView({ block: 'start', behavior: 'instant' });
            }

            controls.hidden = false;
            filter(buttons.find((button) => button.getAttribute("aria-pressed") === "true")?.dataset.filter || "all");

            window.addEventListener("hashchange", openLinkedSetup);
            openLinkedSetup();
            buttons.forEach((button) => {
                button.addEventListener("click", () => filter(button.dataset.filter));
            });
        });
    }

    function setupContact() {
        const form = document.querySelector("[data-contact-form]");
        if (!form) return;

        const status = form.querySelector("[data-contact-status]");
        const copyPreview = form.querySelector("[data-contact-copy]");
        const webmailOptions = form.querySelector("[data-webmail-options]");
        const params = new URLSearchParams(window.location.search);
        const inbox = "jmsalgodev@gmail.com";
        const whatsappNumber = "917010152043";
        const webmail = new Map([
            ["gmail", {
                label: "Gmail",
                url: "https://mail.google.com/mail/",
                subjectKey: "su",
                options: { view: "cm", fs: "1" }
            }],
            ["yahoo", {
                label: "Yahoo Mail",
                url: "https://compose.mail.yahoo.com/",
                subjectKey: "subject"
            }],
            ["outlook", {
                label: "Outlook",
                url: "https://outlook.live.com/mail/0/deeplink/compose",
                subjectKey: "subject"
            }]
        ]);
        let draftVersion = 0;

        function prefill(name, value) {
            const select = form.elements.namedItem(name);
            if (select instanceof HTMLSelectElement && [...select.options].some((option) => option.value === value)) {
                select.value = value;
            }
        }

        function readField(name) {
            const field = form.elements.namedItem(name);
            if (field instanceof HTMLSelectElement) {
                return field.value ? field.selectedOptions[0].textContent.trim() : "";
            }

            return field?.value.trim() || "";
        }

        function setStatus(text) {
            if (status) status.textContent = text;
        }

        async function copyDraft(draft, version) {
            if (navigator.clipboard?.writeText) {
                try {
                    await navigator.clipboard.writeText(draft);
                    if (draftVersion === version) setStatus("Project brief copied.");
                    return;
                } catch {
                    // Show a selectable draft if the browser blocks clipboard access.
                }
            }

            if (draftVersion !== version) return;
            if (copyPreview) {
                copyPreview.value = draft;
                copyPreview.hidden = false;
                copyPreview.focus();
                copyPreview.select();
            }

            setStatus(copyPreview ? "Copy the selected project brief." : "Copy is unavailable in this browser.");
        }

        prefill("service", params.get("project") || params.get("service"));
        prefill("market", params.get("market"));

        const requiredText = [
            [form.elements.namedItem("name"), "Enter your name."],
            [form.elements.namedItem("message"), "Describe your project."]
        ].filter(([field]) => field);

        requiredText.forEach(([field]) => {
            field.addEventListener("input", () => field.setCustomValidity(""));
        });

        form.addEventListener("submit", (event) => {
            event.preventDefault();

            requiredText.forEach(([field, prompt]) => {
                field.setCustomValidity(field.value.trim() ? "" : prompt);
            });
            if (!form.reportValidity()) return;

            const version = ++draftVersion;
            if (copyPreview) copyPreview.hidden = true;
            setStatus("");

            const name = readField("name");
            const email = readField("email");
            const phone = readField("phone");
            const market = readField("market");
            const service = readField("service");
            const message = readField("message");
            const subject = service ? `Project enquiry: ${service}` : "Trading automation project enquiry";
            const fields = [`Name: ${name}`];

            if (email) fields.push(`Email: ${email}`);
            if (phone) fields.push(`Phone: ${phone}`);
            if (market) fields.push(`Market: ${market}`);
            if (service) fields.push(`Project: ${service}`);

            const body = `Hello JMS AlgoDEV,\n\n${fields.join("\n")}\n\n${message}`;

            const channel = event.submitter?.value;
            const provider = webmail.get(channel);
            if (provider) {
                const compose = new URL(provider.url);
                compose.search = new URLSearchParams({
                    ...provider.options,
                    to: inbox,
                    [provider.subjectKey]: subject,
                    body
                });
                window.open(compose.href, "_blank", "noopener,noreferrer");
                setStatus(`Review the draft in ${provider.label} before sending.`);
                return;
            }

            switch (channel) {
                case "copy":
                    copyDraft(`${subject}\n\n${body}`, version);
                    break;
                case "whatsapp":
                    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(body)}`, "_blank", "noopener,noreferrer");
                    setStatus("Review the draft in WhatsApp before sending.");
                    break;
                default:
                    window.location.href = `mailto:${inbox}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`;
                    setStatus("Review the draft in your email app before sending.");
            }
        });

        form.hidden = false;
        if (webmailOptions) webmailOptions.hidden = false;
    }

    // Keep the canonical home path on the web and support local file previews.
    if (location.protocol === "file:") {
        document.querySelectorAll('a[href^="/"]').forEach(link => {
            link.href = "index.html" + link.getAttribute("href").slice(1);
        });
    }

    setupNavigation();
    setupReveal();
    setupFilters();
    setupContact();
})();
