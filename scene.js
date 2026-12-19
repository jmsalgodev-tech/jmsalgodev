(() => {
    'use strict';

    const hero = document.querySelector('.hero-visual');
    const intro = document.querySelector('.page-intro:not(.contact-intro) .container');
    if (!hero && !intro) return;

    const chart = hero?.querySelector('.chart-scene') || document.createElement('canvas');
    if (intro) {
        chart.className = 'intro-chart';
        chart.setAttribute('aria-hidden', 'true');
        intro.prepend(chart);
    }
    const background = chart.getContext('2d');
    const particles = hero?.querySelector('.trails').getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const toggle = document.querySelector('[data-motion]');
    const layers = [background, particles].filter(Boolean);
    if (!background) return;

    let width, height, frame, lastTime = 0, elapsed = 0;
    let paused = motion.matches;
    let visible = true;
    const path = hero
        ? [92,87,89,82,79,83,76,65,68,63,67,58,51,56,55,48,40,45,50,42,35,32,38,34,37,30,28,20,25,21,14,17,9,12,5,10]
        : [83,74,68,73,65,58,64,71,66,60,48,52,46,38,44,51,45,35,29,20,26,18,12,19];
    const flecks = Array.from({ length: 135 }, () => ({
        x: Math.random(), y: Math.random(), speed: .015 + Math.random() * .06,
        size: .5 + Math.random() * 1.4
    }));
    const pointer = { x: -500, y: -500 };

    function candles(time) {
        background.clearRect(0, 0, width, height);
        const spacing = width / path.length;
        const scale = height / 100;
        const value = index => path[index] + 1.9 * Math.sin(index * 2.6 + time * 1.7);
        for (let i = 1; i < path.length; i++) {
            const open = value(i - 1);
            const close = value(i);
            const x = Math.round(i * spacing);
            const y = Math.min(open, close) * scale;
            const body = Math.max(2, Math.abs(close - open) * scale);
            const wick = (2.8 + 2 * Math.cos(i * 3.6)) * scale;
            const rising = open > close;
            background.fillStyle = rising ? '#17e699' : hero ? '#6f9289' : '#fd667d';
            background.globalAlpha = hero ? .215 + .09 * Math.sin(i * .82 + time * .6) : .72;
            background.fillRect(x, y - wick, 1, body + wick * 1.9);
            background.fillRect(x - spacing * .26, y, spacing * .52, body);
        }
        background.globalAlpha = 1;
    }

    function drawParticles(time) {
        particles.clearRect(0, 0, width, height);
        particles.fillStyle = '#68ffbf';
        for (const dot of flecks) {
            const u = (dot.x + dot.speed * time) % 1;
            const x = u * width;
            const y = height * (dot.y + .04 * Math.sin(u * 5 + dot.y * 6));
            const distance = Math.hypot(pointer.x - x, pointer.y - y);
            const strength = Math.max(0, 1 - distance / 140);
            particles.globalAlpha = Math.min(1, (.36 + .32 * Math.sin(time * 2 + dot.x * 80)) + strength);
            particles.fillRect(x + strength * (x - pointer.x), y + strength * (y - pointer.y), dot.size, dot.size);
        }
        // Short bursts run outward along the shoulder of the bull.
        for (let i = 0; i < 16; i++) {
            const t = (time * (.36 + .07 * (i % 4)) + i * .618) % 1;
            const x = width * (.56 + t * .4);
            const y = height * (.25 + (i * 7 % 17) * .032 + .043 * Math.sin(i + t * 4));
            particles.globalAlpha = Math.sin(t * Math.PI) * .63;
            particles.fillRect(x, y, 2, 1.5);
            particles.globalAlpha *= .37;
            particles.fillRect(x - 35 * t, y, 35 * t, 1);
        }
    }

    function paint() {
        candles(elapsed);
        if (particles) drawParticles(elapsed);
    }

    function loop(now) {
        if (now - lastTime >= 32) {
            elapsed += Math.min(now - lastTime, 64) / 1000;
            lastTime = now;
            paint();
        }
        if (hero || elapsed < 4) frame = requestAnimationFrame(loop);
    }

    function sync() {
        cancelAnimationFrame(frame);
        if (toggle) {
            document.documentElement.classList.toggle('paused', paused);
            toggle.setAttribute('aria-pressed', String(!paused));
            toggle.title = paused ? 'Play animations' : 'Pause animations';
            toggle.setAttribute('aria-label', toggle.title);
        }
        if (!paused && visible && !document.hidden) frame = requestAnimationFrame(loop);
    }

    function size() {
        width = chart.clientWidth;
        height = chart.clientHeight;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        for (const context of layers) {
            context.canvas.width = width * ratio;
            context.canvas.height = height * ratio;
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
        }
        paint();
    }

    if (hero) {
        toggle.parentElement.hidden = false;
        toggle.addEventListener('click', () => {
            paused = !paused;
            sync();
        });
        hero.parentElement.addEventListener('pointermove', event => {
            const rect = hero.getBoundingClientRect();
            pointer.x = event.clientX - rect.left;
            pointer.y = event.clientY - rect.top;
        });
        hero.parentElement.addEventListener('pointerleave', () => { pointer.x = -500; });
    }
    motion.addEventListener('change', event => {
        paused = event.matches;
        sync();
    });
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
        }).observe(chart);
    }
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(chart);
    else window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', sync);
    size();
    sync();
})();
