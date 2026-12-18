(function () {
  'use strict';

  // #region YouTube helper
  function getYoutubeThumbnail(src, quality = 'maxres') {
    const match = src.match(
      /(?:embed\/|watch\?v=|youtu\.be\/)([^?&/]+)/i
    );

    if (!match) return '';

    const videoId = match[1];
    const base = `https://i.ytimg.com/vi/${videoId}`;

    const thumbnails = {
      maxres: `${base}/maxresdefault.jpg`,
      sd: `${base}/sddefault.jpg`,
      hq: `${base}/hqdefault.jpg`
    };

    return thumbnails[quality] || thumbnails.hq;
  }
  // #endregion

  // #region Project Card Rendering
  function renderProjectCards() {

    const grids = {
      featured: document.getElementById('projects-grid'),
      showcase: document.getElementById('showcase-grid'),
      archive: document.getElementById('archive-grid'),
      tools: document.getElementById('tools-grid')
    };

    if (!window.PROJECTS) return;

    Object.values(grids).forEach(grid => {
      if (grid) {
        grid.innerHTML = '';
      }
    });

    window.PROJECTS.forEach(p => {

      const section =
        p.section || 'featured';

      const grid =
        grids[section];

      if (!grid) return;

      const carouselImages = p.media
        .map(m => {

          if (!m.type || m.type === 'image') {
            return m.src;
          }

          if (m.type === 'youtube') {
            return m.thumb || getYoutubeThumbnail(m.src);
          }

          return null;
        })
        .filter(Boolean);

      grid.innerHTML += `
      <div class="project-card reveal" data-project-id="${p.id}">
        
        <div
          class="project-media"
          data-project-preview
          data-carousel-images='${JSON.stringify(carouselImages)}'>
        </div>

        <div class="project-content">

          <div class="project-card-tags">

            <div class="project-tag">
              ${p.category}
            </div>

            ${p.legacy ? `
              <div class="project-legacy-tag">
                Archive · ${p.legacyYear || 'Older Work'}
              </div>
            ` : ''}

          </div>

          <h3>${p.title}</h3>

          <p>${p.description}</p>

          <div class="tech-stack">
            ${(p.stack || [])
          .map(t => `<div class="tech-pill">${t}</div>`)
          .join('')}
          </div>

          <button class="btn-view-project">
            View details
          </button>

        </div>

      </div>
    `;
    });

    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('.reveal').forEach(el => {

        gsap.fromTo(el, {
          opacity: 0,
          y: 40
        }, {
          opacity: 1,
          y: 0,
          duration: 1,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 85%'
          }
        });
      });
    }

    document.querySelectorAll('[data-project-id]').forEach(card => {
      const trigger = card.querySelector('.btn-view-project');
      trigger.setAttribute('aria-label', `View details for ${window.PROJECTS.find(p => p.id === card.dataset.projectId)?.title || 'project'}`);

      card.addEventListener('click', () => {

        const project =
          window.PROJECTS.find(
            p => p.id === card.dataset.projectId
          );

        if (project && modalInstance) {
          modalInstance.open(project, trigger);
        }
      });
    });
  }

  const previewCarousels = new Map();
  let previewObserver = null;
  let previewCarouselsPaused = false;

  // Sets a layer's background and probes for maxres → hq fallback
  const thumbnailCache = new Map();

  function setLayerBackground(layer, src) {

    if (!src.includes('maxresdefault')) {
      layer.style.backgroundImage = `url('${src}')`;
      return;
    }

    if (thumbnailCache.has(src)) {
      layer.style.backgroundImage =
        `url('${thumbnailCache.get(src)}')`;
      return;
    }

    const probe = new Image();

    probe.onload = () => {

      const finalSrc =
        probe.naturalWidth <= 120
          ? src.replace('maxresdefault', 'hqdefault')
          : src;

      thumbnailCache.set(src, finalSrc);

      layer.style.backgroundImage =
        `url('${finalSrc}')`;
    };

    probe.onerror = () => {

      const fallback =
        src.replace('maxresdefault', 'hqdefault');

      thumbnailCache.set(src, fallback);

      layer.style.backgroundImage =
        `url('${fallback}')`;
    };

    probe.src = src;
  }

  function InitializeProjectPreviewCarousel() {
    const previews = new Set(document.querySelectorAll('[data-project-preview]'));

    previewCarousels.forEach((state, preview) => {
      if (previews.has(preview)) return;
      previewObserver?.unobserve(preview);
      clearPreviewRotation(state);
      previewCarousels.delete(preview);
    });

    if (!previewObserver && 'IntersectionObserver' in window) {
      previewObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const state = previewCarousels.get(entry.target);
          if (!state) return;

          state.visible = entry.isIntersecting;
          if (!state.visible) {
            clearPreviewRotation(state);
          } else if (!previewCarouselsPaused && document.visibilityState !== 'hidden') {
            createPreviewLayers(state);
            startPreviewRotation(state);
          }
        });
      }, { rootMargin: '250px 0px' });
    }

    previews.forEach(preview => {
      if (previewCarousels.has(preview)) return;

      let images;
      try {
        images = JSON.parse(preview.dataset.carouselImages || '[]');
      } catch {
        return;
      }
      if (!Array.isArray(images) || images.length === 0) return;

      preview.style.position = 'relative';
      preview.style.backgroundImage = 'none';
      const state = {
        preview,
        images,
        visible: false,
        interval: null,
        layersReady: false,
        front: null,
        back: null,
        index: 0
      };
      previewCarousels.set(preview, state);

      if (previewObserver) {
        previewObserver.observe(preview);
      } else {
        state.visible = true;
        if (!previewCarouselsPaused && document.visibilityState !== 'hidden') {
          createPreviewLayers(state);
          startPreviewRotation(state);
        }
      }
    });

    resumeVisiblePreviewCarousels();
  }

  function createPreviewLayers(state) {
    if (state.layersReady) return;

    const createLayer = (src, z) => {
      const layer = document.createElement('div');
      layer.dataset.previewLayer = 'true';
      layer.style.cssText = `
        position: absolute; inset: 0;
        background-size: cover;
        background-position: center;
        background-repeat: no-repeat;
        transition: opacity 0.8s ease;
        z-index: ${z};
      `;
      setLayerBackground(layer, src);
      return layer;
    };

    state.front = createLayer(state.images[0], 1);
    state.preview.appendChild(state.front);

    if (state.images.length > 1) {
      state.back = createLayer(state.images[1], 2);
      state.back.style.opacity = '0';
      state.preview.appendChild(state.back);
    }

    state.layersReady = true;
  }

  function clearPreviewRotation(state) {
    if (state.interval === null) return;
    clearInterval(state.interval);
    state.interval = null;
  }

  function startPreviewRotation(state) {
    if (
      state.interval !== null
      || state.images.length <= 1
      || !state.visible
      || previewCarouselsPaused
      || document.visibilityState === 'hidden'
    ) return;

    state.interval = setInterval(() => {
      if (!state.visible || previewCarouselsPaused || document.visibilityState === 'hidden') {
        clearPreviewRotation(state);
        return;
      }

      state.index = (state.index + 1) % state.images.length;
      setLayerBackground(state.back, state.images[state.index]);
      state.back.style.zIndex = '2';
      state.back.style.opacity = '1';
      state.front.style.zIndex = '1';
      state.front.style.opacity = '0';
      [state.front, state.back] = [state.back, state.front];
    }, 2500);
  }

  function resumeVisiblePreviewCarousels() {
    if (previewCarouselsPaused || document.visibilityState === 'hidden') return;
    previewCarousels.forEach(state => {
      if (!state.visible) return;
      createPreviewLayers(state);
      startPreviewRotation(state);
    });
  }

  function stopAllPreviewCarousels() {
    previewCarouselsPaused = true;
    previewCarousels.forEach(clearPreviewRotation);
  }

  function startAllPreviewCarousels() {
    previewCarouselsPaused = false;
    InitializeProjectPreviewCarousel();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      previewCarousels.forEach(clearPreviewRotation);
      return;
    }
    resumeVisiblePreviewCarousels();
  });

  function setHeroFloatingAnimationsPaused(paused) {
    const gsap = window.gsap;
    if (!gsap || typeof gsap.getTweensOf !== 'function') return;

    const cards = [...document.querySelectorAll(
      '.hero-visual .card-1, .hero-visual .card-2'
    )];
    gsap.getTweensOf(cards).forEach(tween => {
      if (paused) tween.pause();
      else tween.resume();
    });
  }
  // #endregion

  // #region Skills Rendering
  function renderSkills() {
    const container = document.getElementById('skills-container');
    if (!container) return;

    const keys = Object.keys(SKILLS);

    const tabsHTML = `
      <div class="skills-tabs">
        ${keys.map((k, i) => `
          <button class="skill-tab${i === 0 ? ' is-active' : ''}" data-tab="${k}">
            ${SKILLS[k].label}
          </button>
        `).join('')}
      </div>
    `;

    const panelsHTML = keys.map((k, i) => `
      <div class="skills-panel${i === 0 ? ' is-active' : ''}" data-panel="${k}">
        ${SKILLS[k].items.map(item => `
          <div class="skill-item">
            <div class="skill-item-name">${item.name}</div>
            <div class="skill-item-desc">${item.desc}</div>
          </div>
        `).join('')}
      </div>
    `).join('');

    container.innerHTML = tabsHTML + panelsHTML;

    container.querySelectorAll('.skill-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.tab;

        container.querySelectorAll('.skill-tab').forEach(t => t.classList.remove('is-active'));
        container.querySelectorAll('.skills-panel').forEach(p => p.classList.remove('is-active'));

        tab.classList.add('is-active');
        const panel = container.querySelector(`[data-panel="${key}"]`);
        if (!panel) return;

        panel.classList.add('is-active');

        if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.from(panel.querySelectorAll('.skill-item'), {
          opacity: 0,
          y: 14,
          duration: 0.38,
          stagger: 0.055,
          ease: 'power2.out'
        });
      });
    });
  }
  // #endregion

  // #region Project Modal (no autoplay)
  class ProjectModal {
    constructor() {
      this._carouselIndex = 0;
      this._mediaCount = 0;
      this._triggerElement = null;
      this._fsTrigger = null;
      this._build();
      this._bindKeyboard();
    }

    _build() {
      this.overlay = document.createElement('dialog');
      this.overlay.className = 'modal-overlay';

      this.overlay.innerHTML = `
        <div class="modal-container">
          <div class="modal-layout">
            <div class="modal-media">
              <div class="carousel">
                <div class="carousel-track-wrapper">
                  <div class="carousel-track"></div>
                </div>
                <div class="carousel-footer">
                  <button class="carousel-btn js-prev" aria-label="Previous slide">&#8592;</button>
                  <div class="carousel-indicators"></div>
                  <button class="carousel-btn js-next" aria-label="Next slide">&#8594;</button>
                </div>
              </div>
            </div>
            <div class="modal-content">
              <div class="modal-header">
                <div>
                  <div class="modal-tag"></div>
                  <h2 class="modal-title" id="modal-title"></h2>
                  <p class="modal-subtitle"></p>
                </div>
                <button class="modal-close js-close" aria-label="Close">&#10005;</button>
              </div>
              <p class="modal-desc"></p>
              <div class="modal-legacy-note"></div>
              <div>
                <h3 class="modal-section-label">Links</h3>
                 <div class="modal-links"></div>
              </div>

              <div>
               <h3 class="modal-section-label">Role</h3>
               <div class="modal-role"></div>
              </div>
              
              <div>
                <div class="modal-section-label">Tech Stack</div>
                <div class="modal-stack"></div>
              </div>
              <div>
                <div class="modal-section-label">Technical Highlights</div>
                <div class="modal-highlights"></div>
              </div>
              <div class="modal-cs-grid">
                <div class="modal-cs-item challenge">
                  <div class="modal-cs-label">&#9889; Challenge</div>
                  <p class="modal-cs-text js-challenge"></p>
                </div>
                <div class="modal-cs-item solution">
                  <div class="modal-cs-label">&#10003; Solution</div>
                  <p class="modal-cs-text js-solution"></p>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(this.overlay);

      // #region Fullscreen viewer
      const style = document.createElement('style');
      style.textContent = `
        .modal-fs-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.96);
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 99999;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.25s ease;
        }
        .modal-fs-overlay.is-open {
          display: flex;
          opacity: 1;
          pointer-events: all;
        }
        .modal-fs-img {
          max-width: 95vw;
          max-height: 90vh;
          object-fit: contain;
          border-radius: 4px;
          user-select: none;
        }
        .modal-fs-close {
          position: absolute;
          top: 16px;
          right: 16px;
          background: rgba(255, 255, 255, 0.1);
          border: none;
          color: #fff;
          font-size: 18px;
          width: 40px;
          height: 40px;
          border-radius: 50%;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.2s;
        }
        .modal-fs-close:hover {
          background: rgba(255, 255, 255, 0.22);
        }
        .carousel-item--image {
          position: relative;
        }
        .carousel-fs-btn {
          position: absolute;
          bottom: 12px;
          right: 12px;
          background: rgba(0, 0, 0, 0.55);
          border: none;
          color: #fff;
          width: 36px;
          height: 36px;
          border-radius: 6px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          opacity: 0;
          transition: opacity 0.2s, background 0.2s;
          z-index: 10;
        }
        .carousel-item--image:hover .carousel-fs-btn {
          opacity: 1;
        }
        .carousel-fs-btn:focus-visible {
          opacity: 1;
        }
        .carousel-fs-btn:hover {
          background: rgba(0, 0, 0, 0.82);
        }
      `;
      document.head.appendChild(style);

      this._fsOverlay = document.createElement('div');
      this._fsOverlay.className = 'modal-fs-overlay';
      this._fsOverlay.inert = true;
      this._fsOverlay.innerHTML = `
        <button class="modal-fs-close" aria-label="Close fullscreen">&#10005;</button>
        <img class="modal-fs-img" src="" alt="">
      `;
      this.overlay.appendChild(this._fsOverlay);

      this._fsOverlay.querySelector('.modal-fs-close')
        .addEventListener('click', () => this._closeFullscreen());
      this._fsOverlay
        .addEventListener('click', e => { if (e.target === this._fsOverlay) this._closeFullscreen(); });
      // #endregion

      this._container = this.overlay.querySelector('.modal-container');
      this._track = this.overlay.querySelector('.carousel-track');
      this._indicators = this.overlay.querySelector('.carousel-indicators');

      this.overlay.querySelector('.js-prev').addEventListener('click', () => this._go(-1));
      this.overlay.querySelector('.js-next').addEventListener('click', () => this._go(1));
      this.overlay.querySelector('.js-close').addEventListener('click', () => this.close());
      this.overlay.addEventListener('click', e => { if (e.target === this.overlay) this.close(); });
      this._track.addEventListener('click', e => {
        const playButton = e.target.closest('.youtube-play');
        if (playButton) {
          const facade = playButton.closest('.youtube-facade');
          if (facade) this._playYoutubeSlide(Number(facade.dataset.index));
          return;
        }

        const fullscreenButton = e.target.closest('.carousel-fs-btn');
        if (fullscreenButton) {
          this._openFullscreen(fullscreenButton.dataset.fsSrc, fullscreenButton);
        }
      });
      this.overlay.setAttribute('aria-labelledby', 'modal-title');
      this.overlay.addEventListener('cancel', e => {
        e.preventDefault();
        if (this._fsOverlay.classList.contains('is-open')) {
          this._closeFullscreen();
        } else {
          this.close();
        }
      });
    }

    _bindKeyboard() {
      document.addEventListener('keydown', e => {
        if (this._fsOverlay?.classList.contains('is-open')) {
          if (e.key === 'Escape') {
            e.preventDefault();
            this._closeFullscreen();
          }
          return;
        }
        if (!this.overlay.open) return;
        if (e.key === 'ArrowLeft') this._go(-1);
        if (e.key === 'ArrowRight') this._go(1);
      });
    }

    open(project, trigger) {
      stopAllPreviewCarousels();
      this._unloadYoutubePlayer();

      this._triggerElement = trigger || document.activeElement;
      this._projectId = project.id;
      this._carouselIndex = 0;
      this._populate(project);
      this.overlay.showModal();
      setHeroFloatingAnimationsPaused(true);
      this.overlay.classList.add('is-open');
      document.body.style.overflow = 'hidden';
      this.overlay.querySelector('.modal-content').scrollTop = 0;
      this.overlay.querySelector('.js-close').focus();
    }

    close() {
      this._unloadYoutubePlayer();
      if (this._fsOverlay.classList.contains('is-open')) {
        this._closeFullscreen();
      }

      this.overlay.classList.remove('is-open');
      this.overlay.close();
      document.body.style.overflow = '';
      setHeroFloatingAnimationsPaused(false);

      startAllPreviewCarousels();
      const trigger = this._triggerElement;
      const projectCard = [...document.querySelectorAll('[data-project-id]')]
        .find(card => card.dataset.projectId === this._projectId);
      const fallback = projectCard?.querySelector('.btn-view-project');
      const focusTarget = trigger
        && trigger !== document.body
        && trigger.tabIndex >= 0
        ? trigger
        : fallback;
      focusTarget?.focus();
    }

    _openFullscreen(src, trigger) {
      this._fsTrigger = trigger;
      this._fsOverlay.querySelector('.modal-fs-img').src = src;
      this._fsOverlay.inert = false;
      this._fsOverlay.classList.add('is-open');
      this._fsOverlay.querySelector('.modal-fs-close').focus();
    }

    _closeFullscreen() {
      this._fsOverlay.classList.remove('is-open');
      this._fsOverlay.inert = true;
      this._fsTrigger?.focus();
      this._fsTrigger = null;
    }

    _populate(p) {
      this.overlay.querySelector('.modal-tag').textContent = p.category || '';
      this.overlay.querySelector('.modal-title').textContent = p.title || '';
      this.overlay.querySelector('.modal-subtitle').textContent = p.subtitle || '';
      this.overlay.querySelector('.modal-desc').textContent = p.description || '';
      this.overlay.querySelector('.modal-role').textContent = p.role || '';
      this.overlay.querySelector('.js-challenge').textContent = p.challenge || '';
      this.overlay.querySelector('.js-solution').textContent = p.solution || '';

      this.overlay.querySelector('.modal-stack').innerHTML =
        (p.stack || []).map(t => `<div class="tech-pill">${t}</div>`).join('');

      this.overlay.querySelector('.modal-highlights').innerHTML =
        (p.highlights || []).map(h => `<div class="modal-highlight-item">${h}</div>`).join('');

      const linksContainer =
        this.overlay.querySelector('.modal-links');

      const links =
        Object.entries(p.links || {})
          .filter(([, v]) => v);

      linksContainer.style.display =
        links.length ? 'flex' : 'none';

      linksContainer.innerHTML =
        links
          .map(([k, v]) => {

            const label =
              k.charAt(0).toUpperCase()
              + k.slice(1);

            const isPrimary =
              k === 'demo'
                ? ' is-primary'
                : '';

            return `
        <a
          href="${v}"
          class="modal-link-btn${isPrimary}"
          target="_blank"
          rel="noopener noreferrer"
        >
          ${label}
        </a>
      `;
          })
          .join('');


      const legacy =
        this.overlay.querySelector('.modal-legacy-note');

      if (p.legacy) {
        legacy.style.display = 'block';

        legacy.innerHTML = `
        <div class="modal-legacy-title">
          Archive Project · ${p.legacyYear || ''}
        </div>

        <div class="modal-legacy-text">
          This project represents earlier work and is kept in the portfolio for historical context. It does not reflect my current production quality, technical standards, or workflow.
        </div>
      `;
      }
      else {
        legacy.style.display = 'none';
        legacy.innerHTML = '';
      }

      this._buildCarousel(p.media || []);
    }

    _buildCarousel(media) {
      this._unloadYoutubePlayer();
      this._mediaCount = media.length;

      this._track.innerHTML = media.map((m, i) => {
        if (m.type === 'video') {
          return `<div class="carousel-item"><video src="${m.src}" autoplay muted loop playsinline style="width:100%; height:100%; object-fit: cover;"></video></div>`;
        }
        if (m.type === 'youtube') {
          return `<div class="carousel-item youtube-facade" data-index="${i}"></div>`;
        }
        return `
          <div class="carousel-item carousel-item--image">
            <img src="${m.src}" alt="${m.alt || ''}"${m.alt ? '' : ' aria-hidden="true"'} loading="lazy" style="width:100%; height:100%; object-fit: cover;">
            <button class="carousel-fs-btn" data-fs-src="${m.src}" aria-label="View fullscreen">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 3 21 3 21 9"></polyline>
                <polyline points="9 21 3 21 3 15"></polyline>
                <line x1="21" y1="3" x2="14" y2="10"></line>
                <line x1="3" y1="21" x2="10" y2="14"></line>
              </svg>
            </button>
          </div>`;
      }).join('');

      media.forEach((item, index) => {
        if (item.type !== 'youtube') return;

        const facade = this._track.querySelector(
          `.youtube-facade[data-index="${index}"]`
        );
        if (!facade) return;

        facade.dataset.youtubeSrc = item.src;
        const thumbnail = document.createElement('div');
        thumbnail.className = 'youtube-facade-thumb';
        thumbnail.dataset.thumbnailSrc =
          item.thumb || getYoutubeThumbnail(item.src);
        thumbnail.setAttribute('aria-hidden', 'true');

        const playButton = document.createElement('button');
        playButton.type = 'button';
        playButton.className = 'youtube-play';
        playButton.setAttribute(
          'aria-label',
          `Play ${item.alt || 'video'}`
        );
        playButton.innerHTML = `
          <span class="youtube-play-icon" aria-hidden="true">&#9654;</span>
          <span>Play</span>
        `;

        facade.append(thumbnail, playButton);
      });

      this._indicators.innerHTML = media.map((_, i) => `
        <button class="carousel-dot${i === 0 ? ' is-active' : ''}" data-index="${i}" aria-label="Go to slide ${i + 1}"></button>
      `).join('');

      this._indicators.querySelectorAll('.carousel-dot').forEach(dot => {
        dot.addEventListener('click', () => this._set(parseInt(dot.dataset.index, 10)));
      });

      this._carouselIndex = 0;
      this._render();
    }

    _render() {
      this._track.style.transform = `translateX(-${this._carouselIndex * 100}%)`;
      this._indicators.querySelectorAll('.carousel-dot').forEach((dot, i) => {
        dot.classList.toggle('is-active', i === this._carouselIndex);
      });
      this._loadYoutubeThumbnail(this._carouselIndex);
    }

    _loadYoutubeThumbnail(index) {
      const facade = this._track.querySelector(
        `.youtube-facade[data-index="${index}"]`
      );
      const thumbnail = facade?.querySelector('.youtube-facade-thumb');
      if (!thumbnail || thumbnail.dataset.loaded === 'true') return;

      const src = thumbnail.dataset.thumbnailSrc;
      if (!src) return;
      setLayerBackground(thumbnail, src);
      thumbnail.dataset.loaded = 'true';
    }

    _playYoutubeSlide(index) {
      if (!this.overlay.open || index !== this._carouselIndex) return;

      this._unloadYoutubePlayer();
      const facade = this._track.querySelector(
        `.youtube-facade[data-index="${index}"]`
      );
      const src = facade?.dataset.youtubeSrc;
      if (!facade || !src) return;

      const iframe = document.createElement('iframe');
      iframe.className = 'youtube-player';
      iframe.src = `${src}${src.includes('?') ? '&' : '?'}rel=0&modestbranding=1&playsinline=1&autoplay=1`;
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; ');
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      iframe.setAttribute('allowfullscreen', '');
      iframe.setAttribute(
        'title',
        facade.querySelector('.youtube-play')?.getAttribute('aria-label') || 'YouTube video player'
      );
      facade.classList.add('is-playing');
      facade.appendChild(iframe);
      iframe.focus({ preventScroll: true });
    }

    _unloadYoutubePlayer() {
      this._track.querySelectorAll('.youtube-player').forEach(iframe => {
        const facade = iframe.closest('.youtube-facade');
        iframe.removeAttribute('src');
        iframe.remove();
        facade?.classList.remove('is-playing');
      });
    }

    _go(dir) {
      if (this._mediaCount < 2) return;
      this._unloadYoutubePlayer();
      this._carouselIndex = (this._carouselIndex + dir + this._mediaCount) % this._mediaCount;
      this._render();
    }

    _set(index) {
      if (index === this._carouselIndex) return;
      this._unloadYoutubePlayer();
      this._carouselIndex = index;
      this._render();
    }
  }
  // #endregion

  // #region Init
  let modalInstance;

  function init() {
    renderProjectCards();
    InitializeProjectPreviewCarousel();
    renderSkills();
    modalInstance = new ProjectModal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  // #endregion
})();
