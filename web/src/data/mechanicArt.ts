const face = (id: string, side: 'front' | 'back' = 'front') =>
  `https://cards.scryfall.io/grid/${side}/${id[0]}/${id[1]}/${id}.webp`

/**
 * CRD-19: Scryfall's image of the pieces every game shares, by art key. They are always the same few,
 * so they need no lookup and are drawn even while Scryfall does not answer.
 */
export const MECHANIC_ART: Readonly<Record<string, string>> = {
  'tltr/H13': face('7215460e-8c06-47d0-94e5-d1832d0218af'),
  'tdft/14': face('82613de6-ed37-48c1-8d2f-d91a3f496794'),
  'tdft/14#back': face('82613de6-ed37-48c1-8d2f-d91a3f496794', 'back'),
  'trix/6': face('ba64ed3e-93c5-406f-a38d-65cc68472122'),
  'tvow/21': face('dc26e13b-7a0f-4e7f-8593-4f22234f4517'),
  'tvow/21#back': face('dc26e13b-7a0f-4e7f-8593-4f22234f4517', 'back'),
  'tcmr/14': face('bf7f3fc9-35f1-4b8c-b02b-494c71f31107'),
  'tclb/20': face('2c65185b-6cf0-451d-985e-56aa45d9a57d'),
  'tclb/20#back': face('2c65185b-6cf0-451d-985e-56aa45d9a57d', 'back'),
  'tafr/20': face('6f509dbe-6ec7-4438-ab36-e20be46c9922'),
  'tafr/21': face('59b11ff8-f118-4978-87dd-509dc0c8c932'),
  'tafr/22': face('70b284bd-7a8f-4b60-8238-f746bdc5b236'),
  'thob/14': face('53bfaac7-07cf-4637-8f64-aba93ec7fd1a'),
}
