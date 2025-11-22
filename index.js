import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Configuration from .env
const CLOUDFLARE_EMAIL = process.env.CLOUDFLARE_EMAIL;
const CLOUDFLARE_API_KEY = process.env.CLOUDFLARE_API_KEY;
const OLD_IPS_STRING = process.env.OLD_IPS || process.env.OLD_IP; // Support both OLD_IPS and OLD_IP for backward compatibility
const NEW_IP = process.env.NEW_IP;

// Parse OLD_IPS as array (comma-separated or space-separated)
const OLD_IPS = OLD_IPS_STRING
  ? OLD_IPS_STRING.split(/[,\s]+/)
      .map(ip => ip.trim())
      .filter(ip => ip.length > 0)
  : [];

// Cloudflare API base URL
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';

// Validate required environment variables
function validateConfig() {
  const errors = [];
  
  if (OLD_IPS.length === 0) {
    errors.push('OLD_IPS (or OLD_IP) is required in .env file. You can provide multiple IPs separated by commas.');
  }
  
  if (!NEW_IP || NEW_IP.trim() === '') {
    errors.push('NEW_IP is required in .env file');
  }
  
  if (!CLOUDFLARE_EMAIL || CLOUDFLARE_EMAIL.trim() === '') {
    errors.push('CLOUDFLARE_EMAIL is required in .env file');
  }
  
  if (!CLOUDFLARE_API_KEY || CLOUDFLARE_API_KEY.trim() === '') {
    errors.push('CLOUDFLARE_API_KEY is required in .env file');
  }
  
  if (errors.length > 0) {
    console.error('❌ Configuration errors:');
    errors.forEach(error => console.error(`   - ${error}`));
    console.error('\n💡 Make sure your .env file exists and contains the required variables.');
    process.exit(1);
  }
  
  console.log(`🔐 Using Email/API Key authentication (${CLOUDFLARE_EMAIL})`);
}

// Get authentication headers
function getAuthHeaders(includeContentType = false) {
  const headers = {
    'X-Auth-Email': CLOUDFLARE_EMAIL,
    'X-Auth-Key': CLOUDFLARE_API_KEY
  };
  
  // Only include Content-Type when sending a body (POST, PUT, PATCH)
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  
  return headers;
}

// Make API request to Cloudflare
async function cloudflareRequest(endpoint, options = {}) {
  const url = `${CLOUDFLARE_API_BASE}${endpoint}`;
  
  // Determine if we need Content-Type header (only for requests with body)
  const hasBody = options.body !== undefined;
  const authHeaders = getAuthHeaders(hasBody);
  
  // Merge headers properly
  const headers = {
    ...authHeaders,
    ...(options.headers || {})
  };
  
  try {
    const response = await fetch(url, {
      ...options,
      headers
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      const errorMessage = data.errors?.[0]?.message || data.errors?.[0]?.error_chain?.[0]?.message || `API request failed: ${response.statusText}`;
      const errorCode = data.errors?.[0]?.code || response.status;
      throw new Error(`${errorMessage} (Code: ${errorCode})`);
    }
    
    if (data.success === false) {
      const errorMessage = data.errors?.[0]?.message || 'Unknown API error';
      const errorCode = data.errors?.[0]?.code || 'unknown';
      throw new Error(`${errorMessage} (Code: ${errorCode})`);
    }
    
    return data;
  } catch (error) {
    // If it's already our formatted error, re-throw it
    if (error.message.includes('Code:')) {
      throw error;
    }
    throw new Error(`Cloudflare API error: ${error.message}`);
  }
}

// Get all zones (domains) in the account
async function getAllZones() {
  console.log('📡 Fetching all zones...');
  const zones = [];
  let page = 1;
  const perPage = 50;
  
  while (true) {
    const response = await cloudflareRequest(`/zones?page=${page}&per_page=${perPage}`);
    zones.push(...response.result);
    
    if (response.result_info.page >= response.result_info.total_pages) {
      break;
    }
    page++;
  }
  
  console.log(`✅ Found ${zones.length} zone(s)`);
  return zones;
}

// Get all DNS records for a zone
async function getDNSRecords(zoneId) {
  const records = [];
  let page = 1;
  const perPage = 100;
  
  while (true) {
    const response = await cloudflareRequest(`/zones/${zoneId}/dns_records?page=${page}&per_page=${perPage}`);
    records.push(...response.result);
    
    if (response.result_info.page >= response.result_info.total_pages) {
      break;
    }
    page++;
  }
  
  return records;
}

// Update DNS record
async function updateDNSRecord(zoneId, recordId, recordData) {
  const response = await cloudflareRequest(`/zones/${zoneId}/dns_records/${recordId}`, {
    method: 'PUT',
    body: JSON.stringify(recordData)
  });
  
  return response.result;
}

// Main function
async function main() {
  console.log('🚀 Starting Cloudflare IP update process...\n');
  
  // Validate configuration
  validateConfig();
  
  console.log(`🔍 Looking for IPs: ${OLD_IPS.join(', ')}`);
  console.log(`🔄 Replacing with IP: ${NEW_IP}\n`);
  
  try {
    // Get all zones
    const zones = await getAllZones();
    
    if (zones.length === 0) {
      console.log('⚠️  No zones found in your Cloudflare account.');
      return;
    }
    
    let totalScanned = 0;
    let totalUpdated = 0;
    const updates = [];
    const totalZones = zones.length;
    
    // Process each zone
    for (let index = 0; index < zones.length; index++) {
      const zone = zones[index];
      const currentZone = index + 1;
      const percentage = Math.round((currentZone / totalZones) * 100);
      console.log(`\n📋 Processing zone: ${zone.name} (${zone.id})`);
      console.log(`   Progress: ${currentZone}/${totalZones} (${percentage}%)`);
      
      // Get all DNS records for this zone
      const records = await getDNSRecords(zone.id);
      totalScanned += records.length;
      
      console.log(`   Found ${records.length} DNS record(s)`);
      
      // Filter records that contain any OLD_IP in content field
      // This will check all record types: A, AAAA, CNAME, NS, MX, TXT, etc.
      const recordsToUpdate = records.filter(record => {
        if (!record.content) return false;
        return OLD_IPS.some(oldIp => 
          record.content === oldIp || record.content.includes(oldIp)
        );
      });
      
      if (recordsToUpdate.length === 0) {
        console.log(`   ⏭️  No records found with IPs: ${OLD_IPS.join(', ')}`);
        continue;
      }
      
      console.log(`   🔄 Found ${recordsToUpdate.length} record(s) to update:`);
      
      // Update each matching record
      for (const record of recordsToUpdate) {
        try {
          // Find which OLD_IP matches this record
          let matchedOldIp = null;
          for (const oldIp of OLD_IPS) {
            if (record.content === oldIp || record.content.includes(oldIp)) {
              matchedOldIp = oldIp;
              break;
            }
          }
          
          if (!matchedOldIp) continue;
          
          // Determine new content based on record type
          let newContent = NEW_IP;
          
          // For records that might contain IP as part of a larger string
          if (record.content !== matchedOldIp && record.content.includes(matchedOldIp)) {
            // Replace matched OLD_IP with NEW_IP in the content string
            newContent = record.content.replace(matchedOldIp, NEW_IP);
          }
          
          // Build update data based on record type
          const updateData = {
            type: record.type,
            name: record.name,
            content: newContent,
            ttl: record.ttl
          };
          
          // Add type-specific fields
          if (record.proxied !== undefined) {
            updateData.proxied = record.proxied;
          }
          
          if (record.priority !== undefined) {
            updateData.priority = record.priority;
          }
          
          const updatedRecord = await updateDNSRecord(zone.id, record.id, updateData);
          
          totalUpdated++;
          updates.push({
            zone: zone.name,
            record: record.name,
            type: record.type,
            oldContent: record.content,
            newContent: newContent,
            matchedOldIp: matchedOldIp
          });
          
          console.log(`   ✅ Updated [${record.type}]: ${record.name}`);
          console.log(`      ${record.content} → ${newContent} (matched: ${matchedOldIp})`);
        } catch (error) {
          console.error(`   ❌ Failed to update ${record.name} [${record.type}]: ${error.message}`);
        }
      }
    }
    
    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total zones scanned: ${zones.length}`);
    console.log(`Total DNS records scanned: ${totalScanned}`);
    console.log(`Total records updated: ${totalUpdated}`);
    
    if (updates.length > 0) {
      console.log('\n📝 Updated records:');
      updates.forEach((update, index) => {
        console.log(`   ${index + 1}. [${update.type}] ${update.record} (${update.zone})`);
        console.log(`      ${update.oldContent} → ${update.newContent}`);
      });
    }
    
    console.log('\n✅ Process completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

// Run the script
main();
