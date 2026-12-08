const React = require('react')
const { createRoot } = require('react-dom/client')
import * as speedtest from './lib/speed-test.js'
import * as history from './lib/history.js'
import RegionMap from './lib/region-map.jsx'
const sl = require('react-sparklines')
const { Sparklines, SparklinesLine } = sl

// Constants
const ICON_LOCATION = "https://cdn.statically.io/gh/hampusborgos/country-flags/main/svg/"
const RENDER_THROTTLE_MS = 100

// Global state
let globalBlockList = []
let lastRenderTime = 0
let globalStats = { requestsPerSecond: 0 }
let progressState = {
  phase: 'warmup',
  completed: 0,
  total: 0,
  percentage: 0,
  isVisible: true
}

// Theme management
const getTheme = () => {
  const saved = localStorage.getItem('theme')
  if (saved) return saved
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

const setTheme = (theme) => {
  localStorage.setItem('theme', theme)
  document.documentElement.setAttribute('data-theme', theme)
}

// Record history
speedtest.on(history.record)

// Throttled rendering to prevent excessive DOM updates
speedtest.on(() => {
  // Don't render main table during warm-up phase
  if (progressState.isVisible) {
    return
  }
  
  const now = Date.now()
  if (now - lastRenderTime < RENDER_THROTTLE_MS) {
    return // Skip this render to avoid excessive updates
  }
  lastRenderTime = now
  
  // Update stats
  globalStats = speedtest.getStats()
  
  // Clear CSS cache before re-render to pick up theme changes
  cssVariablesCache = null
  
  const scrollPosition = window.scrollY
  render(<Table history={history.read()} blockList={globalBlockList} stats={globalStats} />)
  
  // Preserve scroll position after render
  if (Math.abs(window.scrollY - scrollPosition) > 5) {
    window.scrollTo(0, scrollPosition)
  }
})

// Update blocklist
speedtest.onBlocklistUpdate(blockList => {
  globalBlockList = blockList
})

// Track progress during warm-up phase
speedtest.onProgress(progress => {
  progressState = { ...progress, isVisible: progress.phase === 'warmup' }
  
  if (progress.phase === 'warmup') {
    // Show progress during warm-up
    const container = document.getElementById('content')
    if (container) {
      render(<ProgressIndicator progress={progressState} />)
    }
  } else if (progress.phase === 'testing') {
    // Switch to main table when warm-up is complete
    setTimeout(() => {
      progressState.isVisible = false
      render(<Table history={history.read()} blockList={globalBlockList} stats={globalStats} />)
    }, 500) // Small delay to show completion
  }
})

// Update stats periodically
setInterval(() => {
  if (!progressState.isVisible) {
    globalStats = speedtest.getStats()
    // Trigger a render to update the stats display
    const scrollPosition = window.scrollY
    render(<Table history={history.read()} blockList={globalBlockList} stats={globalStats} />)
    if (Math.abs(window.scrollY - scrollPosition) > 5) {
      window.scrollTo(0, scrollPosition)
    }
  }
}, 1000) // Update every second

/**
 * Render JSX to the content container
 * @param {React.Element} jsx - The JSX element to render
 */
function render(jsx) {
  try {
    const container = document.getElementById('content')
    if (!container) {
      console.error('Content container not found')
      return
    }
    
    if (!container._root) {
      container.innerHTML = ''
      container._root = createRoot(container)
    }
    
    container._root.render(jsx)
  } catch (error) {
    console.error('Render error:', error)
    // Fallback to simple text if React rendering fails
    const container = document.getElementById('content')
    if (container) {
      container.innerHTML = '<p>Error loading speed test. Please refresh the page.</p>'
    }
  }
}

/**
 * Theme toggle button component
 * @returns {React.Element} Theme toggle button
 */
const ThemeToggle = () => {
  const [theme, setThemeState] = React.useState(getTheme())
  
  const handleToggle = () => {
    const current = getTheme()
    const next = current === 'dark' ? 'light' : 'dark'
    setTheme(next)
    setThemeState(next)
    // Clear CSS cache to pick up new theme colors
    cssVariablesCache = null
  }
  
  return (
    <button
      className="theme-toggle"
      onClick={handleToggle}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6">
          <circle cx="12" cy="12" r="5"/>
          <line x1="12" y1="1" x2="12" y2="3"/>
          <line x1="12" y1="21" x2="12" y2="23"/>
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
          <line x1="1" y1="12" x2="3" y2="12"/>
          <line x1="21" y1="12" x2="23" y2="12"/>
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      )}
    </button>
  )
}

/**
 * Pause toggle button component
 * @returns {React.Element} Pause toggle button
 */
const PauseToggle = () => {
  const [paused, setPaused] = React.useState(speedtest.isPaused())
  
  React.useEffect(() => {
    // Listen for pause state changes
    const unsubscribe = speedtest.onPauseChange(setPaused)
    return unsubscribe // Cleanup on unmount
  }, [])
  
  const handleToggle = () => {
    if (paused) {
      speedtest.resume()
    } else {
      speedtest.pause()
    }
  }
  
  return (
    <button
      className="pause-toggle"
      onClick={handleToggle}
      title={paused ? 'Resume testing' : 'Pause testing'}
      aria-label={paused ? 'Resume testing' : 'Pause testing'}
    >
      {paused ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6">
          <polygon points="5 3 19 12 5 21 5 3"/>
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6">
          <rect x="6" y="4" width="4" height="16"/>
          <rect x="14" y="4" width="4" height="16"/>
        </svg>
      )}
      <span>{paused ? 'Resume' : 'Pause'}</span>
    </button>
  )
}

/**
 * Progress indicator component for warm-up phase
 * @param {Object} props - Component props
 * @param {Object} props.progress - Progress state object
 * @returns {React.Element} Progress indicator
 */
const ProgressIndicator = ({ progress }) => {
  const { completed, total, percentage, phase } = progress
  
  return (
    <div>
      <div className="test-controls">
        <PauseToggle />
        <ThemeToggle />
      </div>
      <div className="warmup-panel text-center">
      <div className="mb-4">
        <div className="spinner-border text-primary mb-3" role="status">
          <span className="sr-only">Loading...</span>
        </div>
        <h2>Finding your fastest connections</h2>
        <p className="text-muted">
          {phase === 'warmup' ? 
            'Warming up connections to all Azure regions...' : 
            'Starting latency measurements...'
          }
        </p>
      </div>
      
      <div className="progress mx-auto" style={{ maxWidth: '400px', height: '8px' }}>
        <div 
          className="progress-bar progress-bar-striped progress-bar-animated" 
          role="progressbar" 
          style={{ width: `${percentage}%` }}
          aria-valuenow={percentage}
          aria-valuemin="0" 
          aria-valuemax="100"
        ></div>
      </div>
      
      <div className="mt-2">
        <small className="text-muted">
          {completed} of {total} regions initialized ({percentage}%)
        </small>
      </div>
      
      {phase === 'warmup' && (
        <div className="mt-3">
          <small className="text-info">
            <i className="fas fa-info-circle"></i> First ping to each region includes DNS lookup and is discarded for accuracy
          </small>
        </div>
      )}
      </div>
    </div>
  )
}

/**
 * Render flag icon for a location
 * @param {Object} item - Location item with icon property
 * @returns {React.Element|string} Flag image or empty string
 */
const renderFlag = (item) => {
  if (!item.icon) return ''
  return (
    <img 
      src={ICON_LOCATION + item.icon} 
      className="icon" 
      alt={`${item.name} flag`}
      loading="lazy"
    />
  )
}

/**
 * Get CSS variable values (cached per render cycle)
 */
let cssVariablesCache = null
const getCSSVariables = () => {
  if (!cssVariablesCache) {
    const styles = getComputedStyle(document.documentElement)
    cssVariablesCache = {
      sparklineColor: styles.getPropertyValue('--sparkline-color').trim()
    }
  }
  return cssVariablesCache
}

/**
 * Render a data row for active locations
 * @param {Object} item - Location data with latency information
 * @returns {React.Element} Table row element
 */
const renderRow = (item) => {
  const percentage = Math.min(Math.round(item.percent || 0), 100)
  const { sparklineColor } = getCSSVariables()
  
  const rowStyle = {
    backgroundImage: `linear-gradient(to right, var(--row-gradient-color) ${percentage}%, var(--table-bg) ${percentage}%)`
  }

  return (
    <tr key={item.name} style={rowStyle}>
      <td>
        <div className="region">
          {renderFlag(item)}
          <div>
            <span className="region-name">{item.name}</span>
            {item.availabilityZones && <span className="badge badge-light" title="Availability zones supported">AZ</span>}
            {item.location && <small className="region-location text-muted">{item.location}</small>}
          </div>
        </div>
      </td>
      <td className="latency">
        {Math.round(item.average)}<span className="latency-unit">ms</span>
      </td>
      <td className="history-cell no-mobile">
        {item.values && item.values.length > 0 && (
          <Sparklines
            data={item.values}
            width={200}
            height={48}
            limit={100}
            margin={2}
          >
            <SparklinesLine
              color={sparklineColor}
              style={{ strokeWidth: 2 }}
            />
          </Sparklines>
        )}
      </td>
    </tr>
  )
}

/**
 * Render error row for blocked locations
 * @param {Object} item - Blocked location data
 * @returns {React.Element} Error table row
 */
const renderError = (item, historyData) => {
  const handleRetry = (e) => {
    e.preventDefault()
    try {
      speedtest.retry(item.domain)
    } catch (error) {
      console.error('Retry failed:', error)
    }
  }

  const { sparklineColor } = getCSSVariables()

  return (
    <tr key={item.name} className="blocked-row">
      <td>
        <div className="region">
          {renderFlag(item)}
          <div>
            <span className="region-name">{item.name}</span>
            {item.availabilityZones && <span className="badge badge-light" title="Availability zones supported">AZ</span>}
            {item.location && <small className="region-location text-muted">{item.location}</small>}
          </div>
        </div>
      </td>
      <td>
        <span className="badge badge-danger">NO RESPONSE</span>
        {historyData && historyData.average > 0 && (
          <small className="text-muted" style={{ marginLeft: '8px' }}>
            was {Math.round(historyData.average)}ms
          </small>
        )}
        {' '}
        <button 
          type="button"
          className="btn btn-sm btn-outline-primary"
          onClick={handleRetry}
          title={`Retry ${item.name}`}
          aria-label={`Retry ${item.name}`}
          style={{ marginLeft: '8px' }}
        >
          Retry
        </button>
      </td>
      <td className="history-cell no-mobile">
        {historyData && historyData.values && historyData.values.length > 0 && (
          <Sparklines
            data={historyData.values}
            width={200}
            height={48}
            limit={100}
            margin={2}
          >
            <SparklinesLine
              color={sparklineColor}
              style={{ strokeWidth: 2, opacity: 0.5 }}
            />
          </Sparklines>
        )}
      </td>
    </tr>
  )
}

/**
 * Main table component displaying latency results
 * @param {Object} props - Component props
 * @param {Array} props.history - Array of location latency data
 * @param {Array} props.blockList - Array of blocked/failed locations
 * @param {Object} props.stats - Statistics object with request metrics
 * @returns {React.Element} Complete results table
 */
const Table = ({ history = [], blockList = [], stats = {} }) => {
  // Build lookup of history data by domain for blocked items
  const historyByDomain = {}
  history.forEach(h => { historyByDomain[h.domain] = h })

  // Sort history by average latency for better UX
  const sortedHistory = [...history].sort((a, b) => (a.average || Infinity) - (b.average || Infinity))
  
  return (
    <div>
      <div className="test-controls">
        <PauseToggle />
        <ThemeToggle />
      </div>
      <RegionMap history={history} blockList={blockList} />
      <section className="results-panel" aria-labelledby="results-title">
        <div className="results-heading">
          <div>
            <h2 id="results-title">Your connection to Azure</h2>
            <p>{history.length + blockList.length} regions, ranked by average latency. AZ = availability zones supported.</p>
          </div>
          <div className="results-stats">
            <span className="responding">{history.length} responding</span>
            <span>{blockList.length} not responding</span>
            <span>{stats.requestsPerSecond ? Math.round(stats.requestsPerSecond) : '0'} req/sec</span>
          </div>
        </div>
        <table className="table results-table table-hover">
          <thead>
            <tr>
              <th scope="col">Region</th>
              <th scope="col">Avg. latency</th>
              <th scope="col" className="no-mobile">History</th>
            </tr>
          </thead>
          <tbody>
            {sortedHistory.map(renderRow)}
            {blockList.map(item => renderError(item, historyByDomain[item.domain]))}
          </tbody>
        </table>
      </section>
      
      <footer className="site-footer">
        <div className="footer-grid">
          <div>
            <h2>Open source, worldwide</h2>
            <p>
              <a href="https://github.com/richorama/AzureSpeedTest2" target="_blank" rel="noopener noreferrer">
                Fork on GitHub
              </a>
            </p>
            <p>
              Created by <a href="https://www.twitter.com/richorama/" target="_blank" rel="noopener noreferrer">@richorama</a>
            </p>
          </div>
          
          <div>
            <h2>Made possible by</h2>
            <ul className="list-unstyled">
              <li><a href="https://github.com/TimNilimaa" target="_blank" rel="noopener noreferrer">Tim Nilimaa</a> - Regional contributions and code improvements</li>
              <li><a href="https://github.com/ncareau" target="_blank" rel="noopener noreferrer">NMC</a> - Canada storage accounts</li>
              <li><a href="https://github.com/jurajsucik" target="_blank" rel="noopener noreferrer">Juraj Sucik</a> - Switzerland and Germany accounts</li>
              <li><a href="https://github.com/wi5nia" target="_blank" rel="noopener noreferrer">Tomasz Wisniewski</a> - Poland Central account</li>
              <li><a href="https://github.com/JanuszNowak" target="_blank" rel="noopener noreferrer">Janusz Nowak</a> - Denmark East account</li>
            </ul>
          </div>
          <div>
            <h2>Explore Azure</h2>
            <p>
              Visit the <a href="https://azure.microsoft.com/en-us/regions/" target="_blank" rel="noopener noreferrer">Azure regions page</a> for
              a map of all data centers and the <a href="https://azure.microsoft.com/en-us/regions/services/" target="_blank" rel="noopener noreferrer">feature matrix</a>.
            </p>
            <p>
              Missing a data center? See <a href="https://github.com/richorama/AzureSpeedTest2/issues/12" target="_blank" rel="noopener noreferrer">this issue</a> for more information.
            </p>
          </div>
        </div>
        <p className="disclaimer">
          Latency is indicative, not a measure of maximum Azure performance.
          Use these results as a guide to choosing a region for your location.
        </p>
      </footer>
    </div>
  )
}
