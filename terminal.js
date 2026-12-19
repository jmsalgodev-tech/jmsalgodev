(() => {
    'use strict';

    const terminal = document.querySelector('[data-terminal]');
    if (!terminal) return;

    const canvas = terminal.querySelector('[data-chart]');
    let ink;
    try {
        ink = canvas?.getContext('2d');
    } catch {
        return;
    }
    if (!ink) return;

    const markets = {
        india: [
            { id: 'nifty', name: 'NIFTY 50', venue: 'NSE index', price: 24842.35, change: 0.54, digits: 2, swing: 0.011 },
            { id: 'banknifty', name: 'NIFTY BANK', venue: 'NSE index', price: 51628.40, change: 0.38, digits: 2, swing: 0.013 },
            { id: 'sensex', name: 'SENSEX', venue: 'BSE index', price: 81427.18, change: -0.12, digits: 2, swing: 0.010 },
            { id: 'sensex50', name: 'SENSEX 50', venue: 'BSE index', price: 25382.65, change: 0.28, digits: 2, swing: 0.010 },
            { id: 'bankex', name: 'BANKEX', venue: 'BSE index', price: 62580.15, change: -0.31, digits: 2, swing: 0.012 }
        ],
        forex: [
            { id: 'eurusd', name: 'EUR/USD', venue: 'Currency pair', price: 1.08462, change: 0.21, digits: 5, swing: 0.0061 },
            { id: 'gbpusd', name: 'GBP/USD', venue: 'Currency pair', price: 1.27184, change: 0.17, digits: 5, swing: 0.0071 },
            { id: 'usdjpy', name: 'USD/JPY', venue: 'Currency pair', price: 154.382, change: -0.31, digits: 3, swing: 0.0070 }
        ]
    };
    const timeframes = {
        '5m': { minutes: 5, range: 0.67 },
        '15m': { minutes: 15, range: 1 },
        '1h': { minutes: 60, range: 1.65 },
        '1D': { minutes: 1440, range: 3.2 }
    };
    const palette = {
        background: '#0c1111',
        grid: '#1b3029',
        labels: '#98aaa3',
        gain: '#42f5ac',
        loss: '#ff677e',
        gainVolume: 'rgba(66, 245, 172, .31)',
        lossVolume: 'rgba(255, 103, 126, .31)',
        guide: '#62e6b0',
        crosshair: '#789e91',
        timeBadge: '#204537',
        timeText: '#edf1f9'
    };
    const marketButtons = terminal.querySelectorAll('[data-market]');
    const frameButtons = terminal.querySelectorAll('[data-timeframe]');
    const instrumentSelect = terminal.querySelector('[data-instrument]');
    const playback = terminal.querySelector('[data-playback]');
    const playbackLabel = terminal.querySelector('[data-playback-label]');
    const symbolName = terminal.querySelector('[data-instrument-name]');
    const symbolVenue = terminal.querySelector('[data-instrument-meta]');
    const price = terminal.querySelector('[data-price]');
    const change = terminal.querySelector('[data-change]');
    const readout = terminal.querySelector('[data-chart-readout]');
    const status = terminal.querySelector('[data-chart-status]');
    const barTime = terminal.querySelector('[data-bar-time]');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const shortTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
    const minute = 60_000;
    const day = 1440 * minute;
    const indiaOpen = 9 * 60 + 15;
    const indiaClose = 15 * 60 + 30;
    const historyLength = 54;
    const remembered = { india: markets.india[0], forex: markets.forex[0] };

    let market;
    let instrument;
    let timeframe = '15m';
    let format;
    let bars;
    let random;
    let spread;
    let layout;
    let inspection;
    let animation;
    let paintFrame = 0;
    let ticks = 0;
    let timer = 0;
    let visible = true;
    let playing = !motion.matches;

    function seededRandom(key) {
        let seed = 2166136261;
        for (const character of key) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
        return () => {
            seed = Math.imul(seed, 1664525) + 1013904223 | 0;
            return (seed >>> 0) / 4294967296;
        };
    }

    function weekday(time) {
        const dayOfWeek = new Date(time).getUTCDay();
        return dayOfWeek !== 0 && dayOfWeek !== 6;
    }

    function shiftTime(time, direction) {
        const step = timeframes[timeframe].minutes;
        let next = time + step * minute * direction;

        if (market === 'india' && step < 1440) {
            const minuteOfDay = next % day / minute;
            if (minuteOfDay >= indiaOpen && minuteOfDay < indiaClose) return next;
            let nextSession = Math.floor(time / day) * day + day * direction;
            while (!weekday(nextSession)) nextSession += day * direction;
            const lastStart = indiaOpen + Math.floor((indiaClose - 1 - indiaOpen) / step) * step;
            return nextSession + (direction > 0 ? indiaOpen : lastStart) * minute;
        }

        while (!weekday(next)) next += step * minute * direction;
        return next;
    }

    function makeHistory() {
        const step = timeframes[timeframe].minutes;
        const startingMinute = market === 'india' ? indiaOpen + 240 : 14 * 60;
        let time = Date.UTC(2026, 10, 18) + (step === 1440 ? 0 : startingMinute * minute);
        const times = [];
        for (let index = 0; index < historyLength; index++) {
            times.unshift(time);
            time = shiftTime(time, -1);
        }

        const checkpoints = [-0.88, -0.77, -0.89, -0.63, -0.72, -0.39, -0.54, -0.31, -0.43, -0.19, -0.25, 0.04, 0];
        const direction = instrument.change < 0 ? -1 : 1;
        let open;
        return times.map((barDate, index) => {
            const progress = index / (historyLength - 1) * (checkpoints.length - 1);
            const stage = Math.floor(progress);
            const trend = checkpoints[stage] + ((checkpoints[stage + 1] ?? 0) - checkpoints[stage]) * (progress - stage);
            const close = index === historyLength - 1 ? instrument.price
                : instrument.price + spread * (trend * direction + (random() - 0.5) * 0.18);
            const barOpen = (open ?? close) + (random() - 0.5) * spread * 0.045;
            open = close;
            return {
                time: barDate, open: barOpen, close,
                high: Math.max(barOpen, close) + spread * (0.014 + random() * 0.042),
                low: Math.min(barOpen, close) - spread * (0.014 + random() * 0.042),
                volume: 6 + random() * 32 + Math.abs(close - barOpen) / spread * 150
            };
        });
    }

    function timeLabel(time) {
        return timeframe === '1D' ? shortDate.format(time) : shortTime.format(time);
    }

    function updateReadout(announce = false) {
        const bar = bars[inspection?.index ?? bars.length - 1];
        const fields = 'O ' + format.format(bar.open) + '  H ' + format.format(bar.high)
            + '  L ' + format.format(bar.low) + '  C ' + format.format(bar.close);
        const stamp = shortDate.format(bar.time) + (timeframe === '1D' ? '' :
            ', ' + shortTime.format(bar.time) + (market === 'india' ? ' IST' : ' UTC'));
        readout.textContent = fields;
        if (barTime) barTime.textContent = stamp;
        if (announce) status.textContent = instrument.name + ', ' + stamp + '. ' + fields;
    }

    function updatePrice() {
        const current = bars.at(-1).close;
        const reference = instrument.price / (1 + instrument.change / 100);
        const delta = ((current - reference) / reference * 100).toFixed(2);
        price.textContent = format.format(current);
        change.textContent = (Number(delta) > 0 ? '+' : '') + (Number(delta) === 0 ? '0.00' : delta) + '%';
        change.dataset.direction = Number(delta) > 0 ? 'up' : Number(delta) < 0 ? 'down' : 'flat';
    }

    function resetSeries() {
        random = seededRandom(instrument.id + timeframe);
        format = new Intl.NumberFormat(market === 'india' ? 'en-IN' : 'en-US', {
            minimumFractionDigits: instrument.digits,
            maximumFractionDigits: instrument.digits
        });
        spread = instrument.price * instrument.swing * timeframes[timeframe].range;
        bars = makeHistory();
        layout = undefined;
        inspection = undefined;
        animation = undefined;
        ticks = 0;
        symbolName.textContent = instrument.name;
        symbolVenue.textContent = instrument.venue;
        marketButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.market === market)));
        frameButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.timeframe === timeframe)));
        updatePrice();
        updateReadout();
        schedulePaint();
    }

    function selectInstrument(nextMarket, id) {
        const group = markets[nextMarket];
        const next = group.find(item => item.id === id) ?? remembered[nextMarket];
        if (next === instrument) return;
        if (nextMarket !== market) {
            instrumentSelect.replaceChildren(...group.map(item => new Option(item.name, item.id)));
        }
        market = nextMarket;
        instrument = next;
        remembered[market] = next;
        instrumentSelect.value = next.id;
        resetSeries();
    }

    function tick() {
        let bar = bars.at(-1);
        const from = bar.close;
        const openNewBar = ++ticks >= 8;
        if (openNewBar) {
            ticks = 0;
            bar = { time: shiftTime(bar.time, 1), open: from, close: from, high: from, low: from, volume: 4 };
            bars.push(bar);
            bars.shift();
            if (inspection) inspection.index = Math.max(0, inspection.index - 1);
        }

        const drift = (instrument.price - from) * 0.07;
        bar.close = Math.max(instrument.price * 0.5, from + drift + (random() - 0.5) * spread * 0.1);
        bar.high = Math.max(bar.high, bar.close);
        bar.low = Math.min(bar.low, bar.close);
        bar.volume += 1 + random() * 7;
        animation = motion.matches ? undefined : { start: performance.now(), from, slide: openNewBar };
        updatePrice();
        updateReadout();
        schedulePaint();
    }

    function syncPlayback() {
        playback.setAttribute('aria-pressed', String(playing));
        playbackLabel.textContent = playing ? 'Pause' : 'Play simulation';
        playback.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');

        if (playing && visible && !document.hidden) {
            if (!timer) timer = window.setInterval(tick, 560);
        } else if (timer) {
            window.clearInterval(timer);
            timer = 0;
        }
    }

    function line(x1, y1, x2, y2, color) {
        ink.strokeStyle = color;
        ink.beginPath();
        ink.moveTo(x1, y1);
        ink.lineTo(x2, y2);
        ink.stroke();
    }

    function badge(text, x, y, background, color, maxRight) {
        const width = ink.measureText(text).width + 12;
        const left = Math.max(0, Math.min(x, maxRight - width));
        ink.fillStyle = background;
        ink.fillRect(left, y - 8, width, 16);
        ink.textAlign = 'left';
        ink.fillStyle = color;
        ink.fillText(text, left + 6, y);
    }

    function draw(now) {
        paintFrame = 0;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;

        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const pixelsWide = Math.round(width * ratio);
        const pixelsHigh = Math.round(height * ratio);
        if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
            canvas.width = pixelsWide;
            canvas.height = pixelsHigh;
        }
        ink.setTransform(ratio, 0, 0, ratio, 0, 0);
        ink.fillStyle = palette.background;
        ink.fillRect(0, 0, width, height);
        ink.font = '500 10px Plex, Consolas, monospace';
        ink.textBaseline = 'middle';
        ink.lineWidth = 1;

        const left = 12;
        const right = width - Math.max(58, ink.measureText(format.format(instrument.price)).width + 19);
        const top = 12;
        const bottom = height - 56;
        const volumeBase = height - 25;
        const count = Math.min(bars.length, Math.max(12, Math.floor((right - left) / 8)));
        const start = bars.length - count;
        const series = bars.slice(start);
        const highest = Math.max(...series.map(bar => bar.high));
        const lowest = Math.min(...series.map(bar => bar.low));
        const padding = Math.max((highest - lowest) * 0.1, spread * 0.045);
        const high = highest + padding;
        const low = lowest - padding;
        const maximumVolume = Math.max(...series.map(bar => bar.volume));
        const priceY = value => bottom - (value - low) / (high - low) * (bottom - top);
        const step = (right - left) / count;
        const progress = animation ? Math.min(1, Math.max(0, (now - animation.start) / 240)) : 1;
        const smooth = 1 - (1 - progress) ** 3;
        const slide = animation?.slide ? (1 - smooth) * step : 0;
        const candleX = index => left + (index - start + 0.5) * step + slide;
        layout = { left, right, start, step, slide };

        for (let row = 0; row <= 4; row++) {
            const position = row / 4;
            const y = top + (bottom - top) * position;
            line(left, y, right, y, palette.grid);
            ink.fillStyle = palette.labels;
            ink.textAlign = 'left';
            ink.fillText(format.format(high - (high - low) * position), right + 6, y);
        }

        const columns = width > 530 ? 7 : width > 350 ? 5 : 3;
        for (let column = 0; column < columns; column++) {
            const index = Math.floor(count * (column + 0.5) / columns);
            const x = candleX(start + index);
            line(x, top, x, volumeBase, palette.grid);
            ink.fillStyle = palette.labels;
            ink.textAlign = 'center';
            ink.fillText(timeLabel(series[index].time), x, height - 10);
        }
        line(left, volumeBase, right, volumeBase, palette.grid);

        const last = series.at(-1);
        const activePrice = animation ? animation.from + (last.close - animation.from) * smooth : last.close;
        const candleWidth = Math.max(2, step * 0.56);
        ink.save();
        ink.beginPath();
        ink.rect(left, top, right - left, volumeBase - top);
        ink.clip();
        series.forEach((bar, index) => {
            const x = candleX(start + index);
            const close = bar === last ? activePrice : bar.close;
            const rising = close >= bar.open;
            const tone = rising ? palette.gain : palette.loss;
            const volumeHeight = bar.volume / maximumVolume * 23;
            ink.fillStyle = rising ? palette.gainVolume : palette.lossVolume;
            ink.fillRect(x - candleWidth / 2, volumeBase - volumeHeight, candleWidth, volumeHeight);
            line(x, priceY(bar.high), x, priceY(bar.low), tone);
            ink.fillStyle = tone;
            ink.fillRect(x - candleWidth / 2, Math.min(priceY(bar.open), priceY(close)), candleWidth,
                Math.max(2, Math.abs(priceY(bar.open) - priceY(close))));
        });
        ink.restore();

        ink.save();
        ink.setLineDash([3, 4]);
        line(left, priceY(activePrice), right, priceY(activePrice), palette.guide);
        ink.restore();
        badge(format.format(activePrice), right + 3, priceY(activePrice), palette.guide, palette.background, width - 2);

        if (inspection) {
            if (inspection.index < start) {
                inspection.index = start;
                updateReadout();
            }
            const bar = bars[inspection.index];
            const x = Math.min(right, candleX(inspection.index));
            const y = inspection.y ?? priceY(bar.close);
            ink.save();
            ink.setLineDash([3, 4]);
            line(x, top, x, volumeBase, palette.crosshair);
            if (y >= top && y <= bottom) line(left, y, right, y, palette.crosshair);
            ink.restore();
            const label = timeLabel(bar.time);
            badge(label, x - ink.measureText(label).width / 2 - 6, height - 10, palette.timeBadge, palette.timeText, right);
        }

        if (progress === 1) animation = undefined;
        if (animation) schedulePaint();
    }

    function schedulePaint() {
        if (!paintFrame) paintFrame = window.requestAnimationFrame(draw);
    }

    function clearInspection(announce = false) {
        if (!inspection) return;
        inspection = undefined;
        updateReadout(announce);
        schedulePaint();
    }

    function inspectPoint(event, mode) {
        if (!layout) return;
        const box = canvas.getBoundingClientRect();
        const x = event.clientX - box.left;
        if (x < layout.left || x > layout.right) {
            clearInspection();
            return;
        }
        const index = Math.max(layout.start, Math.min(bars.length - 1,
            layout.start + Math.floor((x - layout.left - layout.slide) / layout.step)));
        const changed = inspection?.index !== index;
        inspection = { index, y: event.clientY - box.top, mode };
        if (changed) updateReadout(mode === 'touch');
        schedulePaint();
    }

    function inspectKeys(event) {
        const first = layout?.start ?? 0;
        const last = bars.length - 1;
        const index = inspection?.index ?? last;
        const positions = {
            ArrowLeft: Math.max(first, index - 1),
            ArrowRight: Math.min(last, index + 1),
            Home: first,
            End: last
        };
        if (event.key === 'Escape') {
            clearInspection(true);
        } else if (Object.hasOwn(positions, event.key)) {
            event.preventDefault();
            inspection = { index: positions[event.key], mode: 'keyboard' };
            updateReadout(true);
            schedulePaint();
        }
    }

    function marketFor(id) {
        return Object.keys(markets).find(key => markets[key].some(item => item.id === id));
    }

    marketButtons.forEach(button => button.addEventListener('click', () => selectInstrument(button.dataset.market)));
    instrumentSelect.addEventListener('change', () => selectInstrument(market, instrumentSelect.value));
    frameButtons.forEach(button => button.addEventListener('click', () => {
        const next = button.dataset.timeframe;
        if (next === timeframe) return;
        timeframe = next;
        resetSeries();
        status.textContent = instrument.name + ', ' + timeframe + ' simulated chart.';
    }));
    playback.addEventListener('click', () => {
        playing = !playing;
        syncPlayback();
        status.textContent = playing ? 'Simulation playing.' : 'Simulation paused.';
    });

    function buildTicker() {
        const ticker = document.querySelector('.ticker');
        if (!ticker) return;
        const track = ticker.querySelector('.ticker-track');
        const instruments = [...markets.india.slice(0, 3), markets.forex[0], markets.forex[2]];
        const quotes = instruments.map(item => {
            const link = document.createElement('a');
            const rand = seededRandom(item.id);
            const direction = Math.sign(item.change);
            const digits = { minimumFractionDigits: item.digits, maximumFractionDigits: item.digits };
            const number = new Intl.NumberFormat('en-US', digits);
            const reference = item.price / (1 + item.change / 100);
            const points = Array.from({length: 37}, (_, i) =>
                18 - direction * (i - 18) * .52 + Math.sin(i * .62) * 4 + (rand() - .5) * 10);
            link.href = '?symbol=' + item.id + '#market-terminal';
            link.dataset.openInstrument = item.id;
            link.className = 'quote';
            link.innerHTML = `<strong>${item.name}</strong><span><span></span><em></em></span>
                <svg viewBox="0 0 90 36" aria-hidden="true">
                    <defs><linearGradient id="${item.id}" x2="0" y2="1">
                        <stop stop-color="currentColor" stop-opacity=".28"/>
                        <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
                    </linearGradient></defs>
                    <path fill="url(#${item.id})"/>
                    <path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
                </svg>`;
            const svg = link.querySelector('svg');
            const [fill, line] = svg.querySelectorAll('path');
            const label = link.querySelector('span span');
            const percent = link.querySelector('em');
            function render(value) {
                const difference = (value / reference - 1) * 100;
                const rising = difference >= 0;
                percent.dataset.direction = svg.dataset.direction = rising ? 'up' : 'down';
                label.textContent = number.format(value);
                percent.textContent = (rising ? '+' : '') + difference.toFixed(2) + '%';
                const d = 'M' + points.map((y, i) => i * 2.5 + ' ' + y.toFixed(1)).join('L');
                line.setAttribute('d', d);
                fill.setAttribute('d', d + 'V36H0Z');
            }
            render(item.price);
            track.append(link);
            return () => {
                const value = item === instrument && visible ? bars.at(-1).close :
                    item.price * (1 + (rand() - .5) * .0007);
                points.shift();
                const y = 18 - direction * 9 - (value / item.price - 1) * 11000;
                points.push(Math.min(35, Math.max(1, y)));
                render(value);
            };
        });
        ticker.hidden = false;
        let index = 0;
        let scrollDirection = 1;
        let browsing = false;
        // Leave the strip under manual control after a swipe or keyboard navigation.
        for (const event of ['pointerdown', 'focusin', 'wheel']) {
            track.addEventListener(event, () => { browsing = true; }, { passive: true });
        }
        window.setInterval(() => {
            if (document.hidden || document.documentElement.classList.contains('paused') ||
                ticker.getBoundingClientRect().bottom < 0 || ticker.getBoundingClientRect().top > innerHeight) return;
            quotes[index++ % quotes.length]();
            if (browsing || index % 9 || track.scrollWidth <= track.clientWidth) return;
            if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 1) scrollDirection = -1;
            if (track.scrollLeft <= 0) scrollDirection = 1;
            const distance = track.children[1].offsetLeft - track.children[0].offsetLeft;
            track.scrollBy({ left: scrollDirection * distance, behavior: 'smooth' });
        }, 480);
    }

    buildTicker();
    document.querySelector('[data-motion]')?.addEventListener('click', () => {
        playing = !document.documentElement.classList.contains('paused');
        syncPlayback();
    });

    document.querySelectorAll('[data-open-market], [data-open-instrument]').forEach(link => {
        link.addEventListener('click', event => {
            if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const id = link.dataset.openInstrument;
            const group = marketFor(id) ?? link.dataset.openMarket;
            if (!Object.hasOwn(markets, group)) return;
            event.preventDefault();
            selectInstrument(group, id);
            terminal.focus({ preventScroll: true });
            terminal.scrollIntoView({ block: 'start' });
        });
    });

    canvas.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch') inspectPoint(event, 'pointer');
    });
    canvas.addEventListener('pointerup', event => {
        if (event.pointerType === 'touch') inspectPoint(event, 'touch');
    });
    canvas.addEventListener('pointerleave', () => {
        if (inspection?.mode === 'pointer') clearInspection();
    });
    canvas.addEventListener('keydown', inspectKeys);
    canvas.addEventListener('blur', () => {
        if (inspection?.mode === 'keyboard') clearInspection();
    });

    if ('ResizeObserver' in window) new ResizeObserver(schedulePaint).observe(canvas);
    else window.addEventListener('resize', schedulePaint);
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            syncPlayback();
        }).observe(canvas);
    }
    document.addEventListener('visibilitychange', syncPlayback);
    motion.addEventListener('change', event => {
        if (!event.matches) return;
        playing = false;
        animation = undefined;
        syncPlayback();
        schedulePaint();
    });

    const query = new URLSearchParams(window.location.search);
    const requestedSymbol = query.get('symbol');
    const requestedMarket = query.get('market') === 'forex' ? 'forex' : 'india';
    canvas.hidden = false;
    playback.hidden = false;
    terminal.querySelector('[data-chart-controls]').hidden = false;
    terminal.querySelector('[data-timeframe-controls]').hidden = false;
    terminal.querySelector('[data-chart-fallback]').hidden = true;
    selectInstrument(marketFor(requestedSymbol) ?? requestedMarket, requestedSymbol);
    syncPlayback();
})();
