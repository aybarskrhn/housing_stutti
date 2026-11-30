// Fictional data shaped like the providers' documented public metadata and TRIAS 1.2 response.
export const listingHtml = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"RealEstateListing","name":"A fictional room in Stuttgart","description":"A room for testing. Two friendly flatmates.","mainEntity":{"@type":"Room","floorSize":{"value":19,"unitCode":"MTK"},"address":{"addressLocality":"Stuttgart","postalCode":"70176"}},"offers":{"price":580,"priceCurrency":"EUR","priceSpecification":{"unitCode":"MON"},"availabilityStarts":"2027-01-01T12:00:00Z"}}</script><script type="application/ld+json">broken metadata</script></head><body></body></html>`;

export const walkingJson = {
  features: [
    {
      type: 'Feature',
      properties: { summary: { duration: 840, distance: 1120 } },
      geometry: {
        type: 'LineString',
        coordinates: [
          [9.16, 48.77],
          [9.17, 48.78],
          [9.1816, 48.7841],
        ],
      },
    },
  ],
};

export const transitXml = `<?xml version="1.0"?><trias:Trias xmlns:trias="http://www.vdv.de/trias"><trias:ServiceDelivery><trias:Status>true</trias:Status><trias:DeliveryPayload><trias:TripResponse><trias:TripResult><trias:Trip><trias:StartTime>2027-01-12T08:00:00Z</trias:StartTime><trias:EndTime>2027-01-12T08:22:00Z</trias:EndTime><trias:TripLeg><trias:InterchangeLeg><trias:Duration>PT4M</trias:Duration></trias:InterchangeLeg></trias:TripLeg><trias:TripLeg><trias:TimedLeg><trias:Service><trias:PublishedLineName><trias:Text>U9</trias:Text></trias:PublishedLineName><trias:DestinationText><trias:Text>Hauptbahnhof</trias:Text></trias:DestinationText></trias:Service><trias:LegBoard><trias:StopPointName><trias:Text>Local stop</trias:Text></trias:StopPointName><trias:ServiceDeparture><trias:TimetabledTime>2027-01-12T08:04:00Z</trias:TimetabledTime><trias:EstimatedTime>2027-01-12T08:05:00Z</trias:EstimatedTime></trias:ServiceDeparture></trias:LegBoard><trias:LegAlight><trias:StopPointName><trias:Text>Hauptbahnhof</trias:Text></trias:StopPointName><trias:ServiceArrival><trias:TimetabledTime>2027-01-12T08:20:00Z</trias:TimetabledTime></trias:ServiceArrival></trias:LegAlight></trias:TimedLeg></trias:TripLeg><trias:TripLeg><trias:InterchangeLeg><trias:Duration>PT2M</trias:Duration></trias:InterchangeLeg></trias:TripLeg></trias:Trip></trias:TripResult></trias:TripResponse></trias:DeliveryPayload></trias:ServiceDelivery></trias:Trias>`;

export const transitousJson = {
  itineraries: [
    {
      duration: 1260,
      startTime: '2027-01-12T08:02:00Z',
      endTime: '2027-01-12T08:23:00Z',
      transfers: 0,
      legs: [
        {
          mode: 'WALK',
          from: { name: 'START' },
          to: { name: 'Marienplatz' },
          duration: 300,
          startTime: '2027-01-12T08:02:00Z',
          endTime: '2027-01-12T08:07:00Z',
          legGeometry: { points: '_p~iF~ps|U_ulLnnqC', precision: 5 },
        },
        {
          mode: 'SUBWAY',
          from: { name: 'Marienplatz' },
          to: { name: 'Hauptbahnhof' },
          duration: 780,
          startTime: '2027-01-12T08:07:00Z',
          endTime: '2027-01-12T08:20:00Z',
          routeShortName: 'U1',
          headsign: 'Fellbach',
          legGeometry: { points: '_mqNvxq`@_seK_mqN', precision: 5 },
        },
        {
          mode: 'WALK',
          from: { name: 'Hauptbahnhof' },
          to: { name: 'END' },
          duration: 180,
          startTime: '2027-01-12T08:20:00Z',
          endTime: '2027-01-12T08:23:00Z',
        },
      ],
    },
  ],
};
