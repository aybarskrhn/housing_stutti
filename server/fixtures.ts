// Fictional data shaped like the providers' documented public metadata and TRIAS 1.2 response.
export const listingHtml = `<html><head><meta property="og:image" content="https://assets.flatsforfriendz.com/rooms/room-hero.jpg"><script type="application/ld+json">{"@context":"https://schema.org","@type":"RealEstateListing","name":"A fictional room in Stuttgart","description":"A room for testing. Two friendly flatmates.","image":["https://assets.flatsforfriendz.com/rooms/room-hero.jpg","https://assets.flatsforfriendz.com/rooms/room-kitchen.jpg"],"mainEntity":{"@type":"Room","floorSize":{"value":19,"unitCode":"MTK"},"address":{"addressLocality":"Stuttgart","postalCode":"70176"}},"offers":{"price":580,"priceCurrency":"EUR","priceSpecification":{"unitCode":"MON"},"availabilityStarts":"2027-01-01T12:00:00Z"}}</script><script type="application/ld+json">broken metadata</script></head><body></body></html>`;

export const wgGesuchtHtml = `<html><head><meta property="og:title" content="Bright room in Stuttgart-West | WG-Gesucht"><meta property="og:image" content="https://img.wg-gesucht.de/media/up/2027/01/room-main.sized.jpg"></head><body>
  <h1 id="sliderTopTitle">Bright room in Stuttgart-West</h1>
  <div id="sliderTop">
    <img src="https://img.wg-gesucht.de/media/up/2027/01/room-main.sized.jpg" data-large="https://img.wg-gesucht.de/media/up/2027/01/room-main.large.jpg" />
    <img data-src="/media/up/2027/01/kitchen.sized.jpg" src="/img/placeholder.png" />
    <img src="https://img.wg-gesucht.de/img/avatar/user-1.jpg" />
    <img src="https://img.wg-gesucht.de/img/logo.svg" />
  </div>
  <div><span class="key_fact_value">620€</span><span class="key_fact_label">Gesamtmiete</span></div>
  <div><span class="key_fact_value">21m²</span><span class="key_fact_label">Zimmergröße</span></div>
  <table>
    <tr><th>Kaltmiete:</th><td>510 €</td></tr>
    <tr><th>Nebenkosten:</th><td>110 €</td></tr>
    <tr><th>Kaution:</th><td>1.000 €</td></tr>
    <tr><th>frei ab:</th><td>01.02.2027</td></tr>
  </table>
  <a id="adresse" href="#map">Rotebühlstraße 80, 70178 Stuttgart (Stuttgart-West) Karte ansehen</a>
  <div id="freitext_0_content" class="freitext">Sunny 21 sqm room facing the courtyard.</div>
  <div id="freitext_2_content" class="freitext">Relaxed 3-person WG with occasional cooking nights.</div>
</body></html>`;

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
