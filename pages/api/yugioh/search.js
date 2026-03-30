export default async function handler( req, res ) {
  if ( req.method !== 'POST' ) {
    return res.status( 405 ).json( { error: 'Method not allowed' } );
  }

  const { searchType, query, limit = 50 } = req.body;

  if ( !searchType || !query ) {
    return res.status( 400 ).json( { error: 'Missing searchType or query' } );
  }

  try {
    let apiUrl = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';

    switch ( searchType ) {
      case 'name':
        apiUrl += `?fname=${ encodeURIComponent( query ) }&num=${ limit }&offset=0`;
        break;
      case 'exact':
        apiUrl += `?name=${ encodeURIComponent( query ) }`;
        break;
      case 'description':
        // Clean and limit the description query to prevent API errors
        const cleanedQuery = query
          .replace( /[^\w\s]/g, ' ' ) // Replace special characters with spaces
          .replace( /\s+/g, ' ' ) // Replace multiple spaces with single space
          .trim()
          .slice( 0, 30 ); // Reduced from 100 to 30 characters for better API stability

        if ( cleanedQuery.length < 3 ) {
          // If cleaned query is too short, return empty results
          return res.status( 200 ).json( { data: [] } );
        }

        apiUrl += `?desc=${ encodeURIComponent( cleanedQuery ) }&num=${ limit }&offset=0`;
        break;
      default:
        return res.status( 400 ).json( { error: 'Invalid searchType' } );
    }

    console.log( `🔍 API Request: ${ searchType } search for "${ query }"` );

    const response = await fetch( apiUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'BoltOCRCardScanner/1.0 (+https://localhost)',
      }
    } );

    if ( !response.ok ) {
      if ( response.status === 400 || response.status === 500 ) {
        // No results found or external API error - treat as empty results
        if ( response.status === 500 ) {
          console.warn( `⚠️ External API returned 500 error for ${ searchType } search: "${ query }" - treating as no results` );
          console.dir( response, { depth: null } );
        }
        return res.status( 200 ).json( { data: [] } );
      }
      throw new Error( `API request failed: ${ response.status } ${ response.statusText }` );
    }

    const data = await response.json();

    console.log( `✅ Found ${ data.data?.length || 0 } results for ${ searchType } search: "${ query }"` );

    res.status( 200 ).json( data );

  } catch ( error ) {
    console.error( `❌ API error for ${ searchType } search "${ query }":`, error );
    res.status( 500 ).json( {
      error: 'API request failed',
      message: error.message
    } );
  }
}
