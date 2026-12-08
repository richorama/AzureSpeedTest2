const React = require('react')
const L = require('leaflet')
import getLocations from './locations.js'
import { regionCoordinates, nearestRegions, estimateLocation, wrapLongitude } from './geography.js'

const locations = getLocations()
const centrePin = '<svg width="32" height="42" viewBox="0 0 32 42" xmlns="http://www.w3.org/2000/svg"><path d="M16 40C13 34 2 24 2 16a14 14 0 1 1 28 0c0 8-11 18-14 24z" fill="#702bb1" stroke="white" stroke-width="2"/><text x="16" y="21" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="bold" font-size="17">?</text></svg>'

const fitCentre = (map, estimate, anchors) => {
  const points = anchors.map(anchor => [
    anchor.coordinates[0],
    estimate.coordinates[1] + wrapLongitude(anchor.coordinates[1] - estimate.coordinates[1])
  ])
  map.fitBounds(L.latLngBounds([estimate.coordinates, ...points]), { padding: [55, 55], maxZoom: 6 })
}

const arrangeLabels = (map, entries) => {
  const bounds = map.getContainer().getBoundingClientRect()
  const visible = [...entries.values()].map(entry => {
    const marker = entry.marker.getElement().getBoundingClientRect()
    return { ...entry, markerBounds: marker }
  }).filter(({ markerBounds }) => markerBounds.right >= bounds.left && markerBounds.left <= bounds.right &&
    markerBounds.bottom >= bounds.top && markerBounds.top <= bounds.bottom)
  visible.sort((a, b) => a.priority - b.priority || a.markerBounds.top - b.markerBounds.top)
  const occupied = visible.map(({ markerBounds }) => markerBounds)
  const pin = map.getContainer().querySelector('.estimated-marker')
  if (pin) occupied.push(pin.getBoundingClientRect())

  visible.forEach(({ markerBounds, ...entry }) => {
    const tooltip = entry.marker.getTooltip()
    const setOffset = (x, y) => {
      tooltip.options.offset = L.point(x, y)
      tooltip.setLatLng(entry.marker.getLatLng())
    }
    setOffset(8, 0)
    const box = tooltip.getElement().getBoundingClientRect()
    const height = box.height + 3
    const candidates = [[0, 0]]
    for (let row = 1; row <= 5; row++) candidates.push([0, -row * height], [0, row * height])
    for (let row = 0; row <= 5; row++) {
      candidates.push([-box.width - markerBounds.width - 16, -row * height])
      if (row) candidates.push([-box.width - markerBounds.width - 16, row * height])
    }

    let best = candidates[0]
    let bestScore = Infinity
    for (const [dx, dy] of candidates) {
      const rect = { left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy }
      let overlap = 0
      occupied.forEach(other => {
        overlap += Math.max(0, Math.min(rect.right, other.right) - Math.max(rect.left, other.left)) *
          Math.max(0, Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top))
      })
      const outside = Math.max(0, bounds.left - rect.left) + Math.max(0, rect.right - bounds.right) +
        Math.max(0, bounds.top - rect.top) + Math.max(0, rect.bottom - bounds.bottom)
      const score = overlap * 100 + outside * 100 + Math.abs(dx) + Math.abs(dy)
      if (score < bestScore) {
        bestScore = score
        best = [dx, dy]
      }
    }
    setOffset(8 + best[0], best[1])
    occupied.push(tooltip.getElement().getBoundingClientRect())
  })
}

const ActiveRegionMap = ({ history, blockList }) => {
  const container = React.useRef(null)
  const map = React.useRef(null)
  const layers = React.useRef(null)
  const markers = React.useRef(new Map())
  const labelFrame = React.useRef(null)
  const hasFocused = React.useRef(false)
  const latest = React.useRef(null)
  const anchors = nearestRegions(history, blockList)
  const anchorKey = JSON.stringify(anchors.map(({ domain, average }) => [domain, average]))
  const estimate = React.useMemo(() => estimateLocation(anchors), [anchorKey])
  latest.current = { estimate, anchors }

  React.useEffect(() => {
    map.current = L.map(container.current, { scrollWheelZoom: false }).setView([20, 10], 2)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, and the GIS user community',
      maxZoom: 12
    }).addTo(map.current)
    layers.current = L.layerGroup().addTo(map.current)
    const scheduleLabels = () => {
      if (labelFrame.current !== null) cancelAnimationFrame(labelFrame.current)
      labelFrame.current = requestAnimationFrame(() => {
        labelFrame.current = null
        arrangeLabels(map.current, markers.current)
      })
    }
    map.current.on('moveend zoomend resize', scheduleLabels)
    const resize = new ResizeObserver(() => map.current.invalidateSize())
    resize.observe(container.current)
    const markInteracted = () => { hasFocused.current = true }
    container.current.addEventListener('pointerdown', markInteracted)
    container.current.addEventListener('wheel', markInteracted)
    container.current.addEventListener('keydown', markInteracted)
    const element = container.current
    return () => {
      element.removeEventListener('pointerdown', markInteracted)
      element.removeEventListener('wheel', markInteracted)
      element.removeEventListener('keydown', markInteracted)
      map.current.off('moveend zoomend resize', scheduleLabels)
      if (labelFrame.current !== null) cancelAnimationFrame(labelFrame.current)
      resize.disconnect()
      map.current.remove()
      markers.current.clear()
    }
  }, [])

  React.useEffect(() => {
    const blocked = new Set(blockList.map(region => region.domain))
    const measurements = new Map(history.map(region => [region.domain, region]))

    locations.forEach(region => {
      const coordinates = regionCoordinates[region.name]
      if (!coordinates) return
      const measurement = measurements.get(region.domain)
      const rank = anchors.findIndex(anchor => anchor.domain === region.domain)
      const status = blocked.has(region.domain) ? 'No response' :
        measurement ? `${Math.round(measurement.average)} ms` : 'Awaiting measurements'
      const label = `${region.name}: ${status}`
      const markerKey = `${rank}:${blocked.has(region.domain)}`
      let entry = markers.current.get(region.domain)
      if (!entry) {
        entry = { marker: L.marker(coordinates, {
          title: label,
          icon: L.divIcon({ className: 'dc-marker', html: '' })
        }).bindTooltip('', {
          permanent: true, direction: 'right', offset: [8, 0], className: 'region-map-label'
        }).addTo(map.current) }
        markers.current.set(region.domain, entry)
      }
      const { marker } = entry
      entry.priority = rank >= 0 ? rank : 3
      marker.options.title = label
      if (entry.key !== markerKey) {
        marker.setIcon(L.divIcon({
          className: `dc-marker ${rank >= 0 ? 'dc-nearest' : ''} ${blocked.has(region.domain) ? 'dc-blocked' : ''}`,
          html: rank >= 0 ? `<span>${rank + 1}</span>` : '',
          iconSize: rank >= 0 ? [26, 26] : [12, 12],
          iconAnchor: rank >= 0 ? [13, 13] : [6, 6]
        }))
        marker.setZIndexOffset(rank >= 0 ? 1000 : 0)
        entry.key = markerKey
      }
      marker.getElement().setAttribute('title', label)
      marker.getElement().setAttribute('aria-label', label)
      const text = document.createElement('span')
      text.textContent = label
      marker.setTooltipContent(text)
    })
    if (labelFrame.current !== null) cancelAnimationFrame(labelFrame.current)
    labelFrame.current = requestAnimationFrame(() => {
      labelFrame.current = null
      arrangeLabels(map.current, markers.current)
    })
  }, [history, blockList, anchorKey])

  React.useEffect(() => {
    layers.current.clearLayers()
    if (estimate) {
      anchors.forEach(anchor => {
        const longitude = estimate.coordinates[1] + wrapLongitude(anchor.coordinates[1] - estimate.coordinates[1])
        L.polyline([estimate.coordinates, [anchor.coordinates[0], longitude]], {
          color: '#b7791f', weight: 2, dashArray: '5 7', interactive: false
        }).addTo(layers.current)
      })
      L.marker(estimate.coordinates, {
        title: 'Latency-weighted region centre, not your location',
        icon: L.divIcon({ className: 'estimated-marker', html: centrePin, iconSize: [32, 42], iconAnchor: [16, 40] })
      }).bindTooltip('Latency-weighted region centre, not your location').addTo(layers.current)
    }
  }, [anchorKey, estimate])

  React.useEffect(() => {
    if (!estimate || hasFocused.current) return
    const measured = new Set([...history, ...blockList].map(region => region.domain))
    const focus = () => {
      if (!hasFocused.current && latest.current.estimate) {
        hasFocused.current = true
        fitCentre(map.current, latest.current.estimate, latest.current.anchors)
      }
    }
    if (locations.every(region => measured.has(region.domain))) {
      focus()
      return
    }
    // Let the first round settle, but don't wait indefinitely for unavailable regions.
    const timer = setTimeout(focus, 5000)
    return () => clearTimeout(timer)
  }, [!!estimate, history.length, blockList.length])

  const focusEstimate = () => {
    hasFocused.current = true
    fitCentre(map.current, estimate, anchors)
  }

  return (
    <>
      <div className="map-toolbar">
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => { hasFocused.current = true; map.current.setView([20, 10], 2) }}>World view</button>
      </div>
      <div ref={container} className="region-map" role="region" aria-label="Interactive map of Azure regions and their latency-weighted centre" />
      <div className="map-details">
        <p className="map-legend"><span className="legend-dc" /> Region <span className="legend-nearest" /> Lowest latency <span className="legend-blocked" /> No response <span className="legend-estimate"><svg width="20" height="26" viewBox="0 0 32 42" aria-hidden="true"><path d="M16 40C13 34 2 24 2 16a14 14 0 1 1 28 0c0 8-11 18-14 24z" fill="#702bb1" stroke="white" strokeWidth="2"/><text x="16" y="21" textAnchor="middle" fill="white" fontFamily="sans-serif" fontWeight="bold" fontSize="17">?</text></svg></span> Weighted centre</p>
        <h3>Three nearest by average latency</h3>
        {anchors.length > 0 && (
          <ol className="map-anchors">
            {anchors.map(anchor => (
              <li key={anchor.domain}><strong>{anchor.name}</strong> {Math.round(anchor.average)} ms</li>
            ))}
          </ol>
        )}
        {estimate ? (
          <p>
            Latency-weighted centre: <strong>{estimate.coordinates[0].toFixed(1)}, {estimate.coordinates[1].toFixed(1)}</strong> (latitude, longitude).
            {' '}<button type="button" className="btn btn-sm btn-outline-primary" onClick={focusEstimate}>Focus centre</button>
          </p>
        ) : (
          <p>{anchors.length < 3 ? 'Waiting for three responding regions to calculate a centre.' :
            'A centre cannot be calculated for these regions.'}</p>
        )}
        <p className="map-caveat">
          The marker is a weighted centre of the three regions, with faster regions weighted more heavily. It is not your location or a triangulation.
          Latency includes HTTP overhead and network routing, so it cannot reliably tell us your distance from a region; you may be outside the area shown.
          No browser geolocation is used. Map tiles are loaded from Esri.
        </p>
      </div>
    </>
  )
}

const RegionMap = ({ history, blockList }) => {
  const [expanded, setExpanded] = React.useState(false)

  return (
    <section className="results-panel map-panel" aria-labelledby="map-title">
      <div className="results-heading">
        <div>
          <h2 id="map-title">
            <svg className="map-title-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            Azure regions on the map <span className="map-experimental">Experimental</span>
          </h2>
          <p>Approximate region centres, not individual datacenter addresses.</p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          aria-expanded={expanded}
          aria-controls="region-map-content"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide map' : 'Show map'}
        </button>
      </div>
      <div id="region-map-content" hidden={!expanded}>
        {expanded && <ActiveRegionMap history={history} blockList={blockList} />}
      </div>
    </section>
  )
}

export default RegionMap
