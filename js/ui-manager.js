/**
 * @fileoverview UI manager module for the device management system.
 * Handles the rendering and interaction of the user interface.
 */

/**
 * UIManager class for managing the user interface.
 */
class UIManager {
  /**
   * Creates a new UIManager instance.
   * @param {MQTTClient} mqttClient The MQTT client instance.
   * @param {WebRTCManager} webRTCManager The WebRTC manager instance.
   */
  constructor(mqttClient, webRTCManager) {
    this.mqttClient = mqttClient;
    this.webRTCManager = webRTCManager;
    this.deviceListContainer = null;
    this.videoPreviewContainer = null;
    this.currentVideoElement = null;
    this.currentAudioElement = null;
    this.filteredDevices = []; // Store filtered devices
    this.originalDeviceList = []; // Store original device list
    this.activeMovement = null;
    this.videoDeviceId = null;

    // Bind event handlers
    this.handleDeviceListUpdate = this.handleDeviceListUpdate.bind(this);
    this.handleDeviceStatusUpdate = this.handleDeviceStatusUpdate.bind(this);
    this.handleRemoteStreamVideoReceived = this.handleRemoteStreamVideoReceived.bind(this);
    this.handleRemoteStreamAudioReceived = this.handleRemoteStreamAudioReceived.bind(this);
    // Set up callbacks
    this.mqttClient.onDeviceListUpdate = this.handleDeviceListUpdate;
    this.mqttClient.onDeviceStatusUpdate = this.handleDeviceStatusUpdate;
    this.webRTCManager.onRemoteStreamVideoReceived = this.handleRemoteStreamVideoReceived;
    this.webRTCManager.onRemoteStreamAudioReceived = this.handleRemoteStreamAudioReceived;
  }

  /**
   * Initializes the UI manager by setting up DOM elements and event listeners.
   */
  init() {
    // Get DOM elements
    this.deviceListContainer = document.getElementById('device-list');
    this.videoPreviewContainer = document.getElementById('video-preview-container');
    this.deviceConsole = this.videoPreviewContainer.closest('.device-console');
    const deviceSearchInput = document.getElementById('device-search');

    // Bind control events
    this.bindControlEvents();

    // Add event listener for device search
    if (deviceSearchInput) {
      deviceSearchInput.addEventListener('input', (e) => {
        this.filterDevices(e.target.value);
      });
    }

    // Initial render
    this.originalDeviceList = this.mqttClient.getDeviceList();
    this.renderDeviceList(this.originalDeviceList);
  }

  /**
   * Renders the list of devices in the UI.
   * @param {Array<Device>} devices The list of devices to render.
   */
  renderDeviceList(devices) {
    if (!this.deviceListContainer) {
      console.error('Device list container not found');
      return;
    }

    // Clear existing content
    this.deviceListContainer.innerHTML = '';

    if (devices.length === 0) {
      this.deviceListContainer.innerHTML = '<div class="alert alert-info text-center">暂无设备。等待设备注册...</div>';
      return;
    }

    // Create table header
    const tableHeader = document.createElement('div');
    tableHeader.className = 'device-table-header row g-3 mb-3 fw-bold';
    tableHeader.innerHTML = `
      <div class="col-md-3">设备名称</div>
      <div class="col-md-3">UUID</div>
      <div class="col-md-2">在线状态</div>
      <div class="col-md-2">最后在线时间</div>
      <div class="col-md-2">操作</div>
    `;
    this.deviceListContainer.appendChild(tableHeader);

    // Create device list items
    devices.forEach(device => {
      const deviceElement = this.createDeviceElement(device);
      this.deviceListContainer.appendChild(deviceElement);
    });
  }

  /**
   * Filters devices based on search query.
   * @param {string} query The search query to filter devices by.
   */
  filterDevices(query) {
    query = query.toLowerCase().trim();

    if (!query) {
      // If no query, show all devices
      this.filteredDevices = [...this.originalDeviceList];
    } else {
      // Filter devices by name or ID
      this.filteredDevices = this.originalDeviceList.filter(device => {
        return device.name.toLowerCase().includes(query) ||
               device.id.toLowerCase().includes(query);
      });
    }

    // Render filtered devices
    this.renderDeviceList(this.filteredDevices);
  }

  /**
   * Creates a DOM element for a single device.
   * @param {Device} device The device to create an element for.
   * @return {HTMLElement} The created device element.
   */
  createDeviceElement(device) {
    const deviceDiv = document.createElement('div');
    deviceDiv.className = 'device-row row g-3 py-2 border-bottom align-items-center';
    deviceDiv.id = `device-${device.id}`;

    // Determine status class and text
    const statusClass = device.isOnline() ? 'status-badge online' : 'status-badge offline';
    const statusText = device.isOnline() ? '在线' : '离线';

    // Format last seen time
    const lastSeenTime = device.lastSeen ? new Date(device.lastSeen).toLocaleString('zh-CN') : '未知';

    deviceDiv.innerHTML = `
      <div class="col-md-3">${device.name}</div>
      <div class="col-md-3">${device.id}</div>
      <div class="col-md-2"><span class="${statusClass}">${statusText}</span></div>
      <div class="col-md-2">${lastSeenTime}</div>
      <div class="col-md-2">
        <button class="btn btn-primary btn-sm view-device-btn" data-device-id="${device.id}">
          <i class="fas fa-eye me-1"></i> 查看
        </button>
      </div>
    `;

    return deviceDiv;
  }

  /**
   * Updates the status of a specific device in the UI.
   * @param {string} deviceId The ID of the device to update.
   * @param {string} status The new status of the device.
   */
  updateDeviceStatus(deviceId, status) {
    const deviceElement = document.getElementById(`device-${deviceId}`);
    if (!deviceElement) {
      return;
    }

    // Update status badge
    const statusElement = deviceElement.querySelector('.status-badge');
    if (statusElement) {
      statusElement.textContent = status === 'online' ? '在线' : '离线';
      statusElement.className = status === 'online' ? 'status-badge online' : 'status-badge offline';
    }
  }

  /**
   * Binds event listeners for control buttons.
   */
  bindControlEvents() {
    // Use event delegation for device controls
    this.deviceListContainer.addEventListener('click', (event) => {
      const target = event.target;

      // Handle view button - navigate to device detail page
      if (target.classList.contains('view-device-btn') || target.closest('.view-device-btn')) {
        const btn = target.classList.contains('view-device-btn') ? target : target.closest('.view-device-btn');
        const deviceId = btn.getAttribute('data-device-id');
        this.showDeviceDetails(deviceId);
      }
    });

    // Handle device detail page controls
    document.addEventListener('click', (event) => {
      const target = event.target.closest('button');
      if (!target) return;

      // Back to devices button
      if (target.matches('.nav-item') && this.videoDeviceId) {
        this.stopVideoCommunication(this.videoDeviceId);
      } else if (target.id === 'back-to-devices') {
        this.showDeviceList();
      }
      // Start video button on device detail page
      else if (target.id === 'start-video-btn') {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        if (deviceId) this.startVideoPreview(deviceId);
      }
      // Stop video button on device detail page
      else if (target.id === 'stop-video-btn') {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        if (deviceId) this.stopVideoCommunication(deviceId);
      }
      // Start talk button on device detail page
      else if (target.id === 'start-talk-btn') {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        if (deviceId) this.startVoiceTalk(deviceId);
      }
      // Stop talk button on device detail page
      else if (target.id === 'stop-talk-btn') {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        if (deviceId) this.stopAudioCommunication(deviceId);
      }
      // Save device mode button on device detail page
      else if (target.id === 'save-device-mode') {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        const mode = document.getElementById('device-mode-select')?.value;
        if (deviceId && mode) this.sendControlCommand(deviceId, `set_mode:${mode}`);
      }
      // PTZ and action buttons. Movement buttons use pointer events below so
      // a long press does not also trigger a duplicate click on mobile.
      else if (target.classList.contains('ptz-btn') || target.classList.contains('action-btn')) {
        const deviceId = document.getElementById('current-device-id')?.textContent;
        const command = target.getAttribute('data-command');
        if (deviceId && command) this.sendControlCommand(deviceId, command);
      }
    });

    document.addEventListener('pointerdown', (event) => {
      const button = event.target.closest?.('.movement-btn');
      if (!button || event.button !== 0) return;

      event.preventDefault();
      button.setPointerCapture?.(event.pointerId);
      this.startMovement(button, event.pointerId);
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      document.addEventListener(type, (event) => {
        if (event.pointerId === this.activeMovement?.pointerId) this.stopMovement();
      });
    }
    window.addEventListener('blur', () => this.stopMovement());
    window.addEventListener('pagehide', () => this.stopMovement());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopMovement();
    });

    document.addEventListener('click', (event) => {
      const fullscreenButton = event.target.closest?.('#video-fullscreen-btn');
      if (fullscreenButton) this.toggleVideoFullscreen();

      const pipButton = event.target.closest?.('#video-pip-btn');
      if (pipButton) this.toggleVideoPictureInPicture();
    });

    document.addEventListener('fullscreenchange', () => {
      this.setVideoFullscreen(document.fullscreenElement === this.videoPreviewContainer);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !document.fullscreenElement) this.setVideoFullscreen(false);
    });
  }

  setVideoFullscreen(enabled) {
    this.stopMovement();
    this.videoPreviewContainer.classList.toggle('is-fullscreen', enabled);
    document.documentElement.classList.toggle('video-fullscreen', enabled);
    const button = document.getElementById('video-fullscreen-btn');
    const label = enabled ? '退出全屏' : '全屏控制';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span').textContent = label;
    button.querySelector('i').className = enabled ? 'fas fa-compress' : 'fas fa-expand';
  }

  /** Uses the browser Fullscreen API, with a CSS fallback for iOS browsers. */
  async toggleVideoFullscreen() {
    const container = this.videoPreviewContainer;
    if (document.fullscreenElement === container) {
      this.stopMovement();
      await document.exitFullscreen().catch(console.warn);
    } else if (container.classList.contains('is-fullscreen')) {
      this.setVideoFullscreen(false);
    } else if (this.currentVideoElement) {
      this.stopMovement();
      if (container.requestFullscreen && document.fullscreenEnabled) {
        try {
          await container.requestFullscreen();
          if (!this.currentVideoElement) await document.exitFullscreen();
          return;
        } catch (error) {
          console.warn('Using in-page fullscreen:', error);
        }
      }
      if (this.currentVideoElement) this.setVideoFullscreen(true);
    }
  }

  /** Opens native Picture-in-Picture where supported. */
  async toggleVideoPictureInPicture() {
    const video = this.currentVideoElement;
    if (!video || !document.pictureInPictureEnabled || !video.requestPictureInPicture) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch (error) {
      console.warn('Picture-in-Picture unavailable:', error);
    }
  }

  /** Starts a movement command and repeats it every 100ms while held. */
  startMovement(button, pointerId) {
    const deviceId = document.getElementById('current-device-id')?.textContent;
    const command = button?.getAttribute('data-command');
    if (!deviceId || !command) return;

    this.stopMovement();
    this.activeMovement = { button, deviceId, command, pointerId, timer: null };
    button.classList.add('is-pressed');
    this.sendControlCommand(deviceId, command);

    if (command !== 'move_stop') {
      this.activeMovement.timer = window.setInterval(() => {
        if (this.activeMovement) {
          this.sendControlCommand(this.activeMovement.deviceId, this.activeMovement.command);
        }
      }, 100);
    }
  }

  /** Stops a held movement button and tells the car to stop. */
  stopMovement() {
    const active = this.activeMovement;
    if (!active) return;

    window.clearInterval(active.timer);
    active.button.classList.remove('is-pressed');
    this.activeMovement = null;

    if (active.command !== 'move_stop') {
      this.sendControlCommand(active.deviceId, 'move_stop');
    }
  }

  /**
   * Shows device detail page for a specific device.
   * @param {string} deviceId The ID of the device to show.
   */
  showDeviceDetails(deviceId) {
    // Hide all content views
    document.querySelectorAll('.content-view').forEach(view => {
      view.classList.remove('active');
    });

    // Show device detail view
    const deviceDetailView = document.getElementById('device-detail');
    if (deviceDetailView) {
      deviceDetailView.classList.add('active');

      // Set the current device ID
      let deviceIdEl = document.getElementById('current-device-id');
      if (!deviceIdEl) {
        deviceIdEl = document.createElement('div');
        deviceIdEl.id = 'current-device-id';
        deviceIdEl.style.display = 'none';
        document.body.appendChild(deviceIdEl);
      }
      deviceIdEl.textContent = deviceId;

      // Update device detail header
      const devices = this.mqttClient.getDeviceList();
      const device = devices.find(d => d.id === deviceId);
      if (device) {
        const headerEl = document.getElementById('device-detail-header');
        if (headerEl) {
          headerEl.innerHTML = `
            <h3>${device.name}</h3>
            <p class="text-muted mb-0">ID: ${device.id} | 状态: <span class="${device.isOnline() ? 'status-badge online' : 'status-badge offline'}">${device.isOnline() ? '在线' : '离线'}</span></p>
          `;
        }
      }
    }
  }

  /**
   * Shows the device list view.
   */
  showDeviceList() {
    this.stopMovement();
    if (this.videoDeviceId) this.stopVideoCommunication(this.videoDeviceId);
    // Hide all content views
    document.querySelectorAll('.content-view').forEach(view => {
      view.classList.remove('active');
    });

    // Show device management view
    const deviceManagementView = document.getElementById('device-management');
    if (deviceManagementView) {
      deviceManagementView.classList.add('active');
    }
  }

  /**
   * Shows video preview in the UI.
   * @param {MediaStream} stream The video stream to display.
   */
  showVideoPreview(stream) {
    if (!this.videoPreviewContainer) {
      console.error('Video preview container not found');
      return;
    }

    if (!stream || this.currentVideoElement?.srcObject === stream) return;
    if (!this.currentVideoElement) {
      // Native video fullscreen would hide the sibling driving controls.
      const video = document.createElement('video');
      video.id = 'video-preview';
      video.className = 'video-preview-element';
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      this.videoPreviewContainer.prepend(video);
      this.currentVideoElement = video;
      this.deviceConsole.classList.add('has-video');
      document.getElementById('video-pip-btn').hidden =
        !document.pictureInPictureEnabled || !video.requestPictureInPicture;
    }
    this.currentVideoElement.srcObject = stream;
    stream.addEventListener('inactive', () => {
      if (this.currentVideoElement?.srcObject === stream) this.clearVideoPreview();
    }, { once: true });
  }

  clearVideoPreview() {
    this.setVideoFullscreen(false);
    if (document.fullscreenElement === this.videoPreviewContainer) {
      document.exitFullscreen().catch(console.warn);
    }
    const video = this.currentVideoElement;
    if (video) {
      if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(console.warn);
      video.srcObject = null;
      video.remove();
      this.currentVideoElement = null;
    }
    this.deviceConsole.classList.remove('has-video');
  }

  showAudioPlay(stream) {
    const audioElement = document.getElementById('audio-preview');
    if (audioElement) {
      // Hide the audio element as requested
      audioElement.style.display = 'none';
      audioElement.srcObject = stream;
      // Mute the audio to allow autoplay without user interaction
      audioElement.muted = false;
      // Attempt to play the audio automatically
      const playPromise = audioElement.play();
      if (playPromise !== undefined) {
        playPromise.catch(error => {
          console.log('Audio autoplay was prevented:', error);
          // If autoplay is blocked, we can try other strategies, but hiding as requested
        });
      }
    }
  }

  /**
   * Updates the UI based on current state.
   */
  updateUI() {
    // Update device list
    this.renderDeviceList(this.mqttClient.getDeviceList());
  }

  /**
   * Handles device list update events from MQTT client.
   * @param {Array<Device>} devices The updated list of devices.
   */
  handleDeviceListUpdate(devices) {
    // Update the original device list
    this.originalDeviceList = [...devices];

    // Apply current filter or show all if no filter is active
    const searchInput = document.getElementById('device-search');
    if (searchInput && searchInput.value.trim()) {
      // Reapply filter if there's an active search
      this.filterDevices(searchInput.value);
    } else {
      // Otherwise show all devices
      this.renderDeviceList(devices);
    }
  }

  /**
   * Handles device status update events from MQTT client.
   * @param {string} deviceId The ID of the device whose status changed.
   * @param {string} status The new status of the device.
   */
  handleDeviceStatusUpdate(deviceId, status) {
    this.updateDeviceStatus(deviceId, status);
  }

  /**
   * Handles remote stream received events from WebRTC manager.
   * @param {MediaStream} stream The received remote stream.
   */
  handleRemoteStreamVideoReceived(stream) {
    if (this.videoDeviceId) this.showVideoPreview(stream);
  }

  handleRemoteStreamAudioReceived(stream) {
    this.showAudioPlay(stream);
  }

  /**
   * Starts video preview for a specific device.
   * @param {string} deviceId The ID of the device to start video preview for.
   */
  startVideoPreview(deviceId) {
    console.log(`Starting video preview for device: ${deviceId}`);
    this.videoDeviceId = deviceId;
    this.webRTCManager.startVideoPreview(deviceId);
  }

  /**
   * Starts voice talk for a specific device.
   * @param {string} deviceId The ID of the device to start voice talk for.
   */
  startVoiceTalk(deviceId) {
    console.log(`Starting voice talk for device: ${deviceId}`);
    this.webRTCManager.startVoiceTalk(deviceId);
  }

  /**
   * Stops all communication with a specific device.
   * @param {string} deviceId The ID of the device to stop communication with.
   */
  stopVideoCommunication(deviceId) {
    console.log(`Stopping communication with device: ${deviceId}`);
    this.videoDeviceId = null;
    this.clearVideoPreview();
    this.webRTCManager.stopVideoCommunication(deviceId);
  }

  stopAudioCommunication(deviceId) {
    console.log(`Stopping communication with device: ${deviceId}`);
    this.webRTCManager.stopAudioCommunication(deviceId);

    // Hide audio element if it exists
    const audioElement = document.getElementById('audio-preview');
    if (audioElement) {
      audioElement.style.display = 'none';
      audioElement.srcObject = null;
    }
  }

  /**
   * Sends a control command to a specific device.
   * @param {string} deviceId The ID of the device to send the command to.
   * @param {string} command The command to send.
   */
  sendControlCommand(deviceId, command) {
    console.log(`Sending command '${command}' to device: ${deviceId}`);
    this.mqttClient.sendControlCommand(deviceId, command);
  }
}
