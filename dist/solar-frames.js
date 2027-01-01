// NASA/SDO public browse JPEGs. Full disk, native agency palettes. Only AIA stamps specify UT.
export const SOLAR_FRAMES = [
  {
    "id": "0171",
    "angstrom": 171,
    "src": "./assets/solar-aia/0171.jpg",
    "utc": "2024-05-10T12:56:58Z",
    "source": "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/10/20240510_125658_1024_0171.jpg",
    "credit": "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.",
    "instrument": "AIA",
    "width": 1024,
    "height": 1024,
    "sha256": "8d71b86b7b7a90c8aa8a0c00ae7efa82e2e5d0499751e967d487c482d8c40925",
    "bytes": 204554,
    "archiveTime": "2024-05-10T12:56:58",
    "timeScale": "UT"
  },
  {
    "id": "0193",
    "angstrom": 193,
    "src": "./assets/solar-aia/0193.jpg",
    "utc": "2024-05-10T12:57:41Z",
    "source": "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/10/20240510_125741_1024_0193.jpg",
    "credit": "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.",
    "instrument": "AIA",
    "width": 1024,
    "height": 1024,
    "sha256": "2bf6ac9f6469d6d542210efa9ab36dcb0068d8e62542b70d6d21c42480944cf6",
    "bytes": 157464,
    "archiveTime": "2024-05-10T12:57:41",
    "timeScale": "UT"
  },
  {
    "id": "0304",
    "angstrom": 304,
    "src": "./assets/solar-aia/0304.jpg",
    "utc": "2024-05-10T12:59:06Z",
    "source": "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/10/20240510_125906_1024_0304.jpg",
    "credit": "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.",
    "instrument": "AIA",
    "width": 1024,
    "height": 1024,
    "sha256": "c08e5ca4d02cf15f385839817028958c0714dbd3473eb80726fc617e57e39ec4",
    "bytes": 244478,
    "archiveTime": "2024-05-10T12:59:06",
    "timeScale": "UT"
  },
  {
    "id": "HMIIC",
    "angstrom": 6173,
    "src": "./assets/solar-aia/HMIIC.jpg",
    "utc": null,
    "source": "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/10/20240510_130000_1024_HMIIC.jpg",
    "credit": "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.",
    "instrument": "HMI",
    "width": 1024,
    "height": 1024,
    "sha256": "54a578118514b6355191570b9012c4ea1a1d19aa919e9fffc06b601dc2779f89",
    "bytes": 216213,
    "archiveTime": "2024-05-10T13:00:00",
    "timeScale": null
  }
];

// Five consecutive full-disk AIA 171 Å browse frames; never interpolate pixels.
// The second entry reuses the same physical asset as the static 171 Å channel.
const fixed171=SOLAR_FRAMES.find(f=>f.id==='0171');
const seriesFrame=(key,bytes,sha256)=>{
 const archiveTime='2024-05-10T'+key.slice(0,2)+':'+key.slice(2,4)+':'+key.slice(4,6);
 return Object.freeze({...fixed171,id:'171-'+key,src:'./assets/solar18/171-'+key+'.jpg',archiveTime,utc:archiveTime+'Z',
  source:'https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/10/20240510_'+key+'_1024_0171.jpg',bytes,sha256});
};
export const SOLAR_SERIES=Object.freeze([
 seriesFrame('124622',204801,'78abb19586d4b3e51e55ffd3a4971de1deb4cc99fd232ec972932326397b8556'),fixed171,
 seriesFrame('130658',205035,'3de717815df02530993cb75e7f8f861ed9f8b351f32fecfa3aa5c1a6bd117b81'),
 seriesFrame('131622',204773,'be3b5f5d62fa63768d4c9905c8113925d4ef43efed4a4c05fdba11f31deaeb82'),
 seriesFrame('132622',204766,'395d83bba22338285659528e0dec55aa2f6b63e646c3cab1c037aa4a8cda7398')
]);
