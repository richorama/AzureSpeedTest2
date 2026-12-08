// Approximate region/city centres, not individual datacenter addresses: [latitude, longitude].
export const regionCoordinates = {
  'Israel Central': [31.9, 34.8],
  'West Europe': [52.37, 4.9],
  'Southeast Asia': [1.35, 103.82],
  'East Asia': [22.32, 114.17],
  'North Central US': [41.88, -87.63],
  'North Europe': [53.35, -6.26],
  'South Central US': [29.42, -98.49],
  'West US': [37.77, -122.42],
  'East US': [37.43, -78.66],
  'Japan East': [35.68, 139.69],
  'Japan West': [34.69, 135.5],
  'Central US': [41.59, -93.62],
  'East US 2': [37.43, -78.66],
  'Australia Southeast': [-37.81, 144.96],
  'Australia East': [-33.87, 151.21],
  'UK West': [51.48, -3.18],
  'UK South': [51.51, -0.13],
  'Canada Central': [43.65, -79.38],
  'Canada East': [46.81, -71.21],
  'West US 2': [47.23, -119.85],
  'West India': [19.08, 72.88],
  'South India': [13.08, 80.27],
  'Central India': [18.52, 73.86],
  'Korea Central': [37.57, 126.98],
  'Korea South': [35.18, 129.08],
  'West Central US': [41.14, -104.82],
  'France Central': [48.86, 2.35],
  'South Africa North': [-26.2, 28.04],
  'UAE North': [25.2, 55.27],
  'Germany West Central': [50.11, 8.68],
  'Norway East': [59.91, 10.75],
  'Brazil South': [-23.55, -46.63],
  'Sweden Central': [60.67, 17.14],
  'West US 3': [33.45, -112.07],
  'Qatar Central': [25.29, 51.53],
  'Poland Central': [52.23, 21.01],
  'Italy North': [45.46, 9.19],
  'Mexico Central': [20.59, -100.39],
  'Australia Central': [-35.28, 149.13],
  'Jio India West': [22.47, 70.06],
  'Switzerland North': [47.38, 8.54],
  'New Zealand North': [-36.85, 174.76],
  'Malaysia West': [3.14, 101.69],
  'Indonesia Central': [-6.21, 106.85],
  'Chile Central': [-33.45, -70.67],
  'Spain Central': [40.42, -3.7],
  'Austria East': [48.21, 16.37],
  'Denmark East': [55.68, 12.57],
  'Belgium Central': [50.85, 4.35],
  'India South Central': [17.39, 78.49]
}

const EARTH_RADIUS_KM = 6371
const radians = degrees => degrees * Math.PI / 180
export const wrapLongitude = longitude => ((longitude + 180) % 360 + 360) % 360 - 180

export const distanceKm = ([lat1, lon1], [lat2, lon2]) => {
  const a = Math.sin(radians(lat2 - lat1) / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) *
    Math.sin(radians(lon2 - lon1) / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))))
}

export const nearestRegions = (history, blockList = []) => {
  const blocked = new Set(blockList.map(region => region.domain))
  return history
    .filter(region => !blocked.has(region.domain) && regionCoordinates[region.name] &&
      Number.isFinite(region.average) && region.average >= 0)
    .map(region => ({ ...region, coordinates: regionCoordinates[region.name] }))
    .sort((a, b) => a.average - b.average)
    .slice(0, 3)
}

export const estimateLocation = anchors => {
  if (anchors.length !== 3) return null

  // Average unit vectors, rather than longitude degrees, to handle the date line.
  const vector = [0, 0, 0]
  let totalWeight = 0
  for (const anchor of anchors) {
    const [latitude, longitude] = anchor.coordinates
    const lat = radians(latitude)
    const lon = radians(longitude)
    const weight = 1 / Math.max(1, anchor.average)
    vector[0] += weight * Math.cos(lat) * Math.cos(lon)
    vector[1] += weight * Math.cos(lat) * Math.sin(lon)
    vector[2] += weight * Math.sin(lat)
    totalWeight += weight
  }
  const length = Math.hypot(...vector)
  if (length < totalWeight * 1e-10) return null

  return {
    coordinates: [
      Math.atan2(vector[2], Math.hypot(vector[0], vector[1])) * 180 / Math.PI,
      wrapLongitude(Math.atan2(vector[1], vector[0]) * 180 / Math.PI)
    ]
  }
}
