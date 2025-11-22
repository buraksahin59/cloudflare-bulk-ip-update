# Cloudflare IP Update Script

This script automatically updates DNS records in your Cloudflare account by replacing an old IP address with a new one across all zones.

## Features

- Scans all zones (domains) in your Cloudflare account
- Finds all DNS records (A, AAAA, CNAME, NS, etc.) containing any of the old IP addresses
- Updates them with the new IP address
- Supports multiple old IPs to replace with a single new IP
- Provides detailed terminal logs with progress information

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file based on `.env.example`:
```bash
cp .env.example .env
```

3. Configure your `.env` file:
   - **CLOUDFLARE_EMAIL**: Your Cloudflare account email
   - **CLOUDFLARE_API_KEY**: Your Cloudflare Global API Key
   - **OLD_IPS**: The IP address(es) you want to replace (comma or space separated)
     - Example: `OLD_IPS=192.168.1.100,192.168.1.101,10.0.0.1`
     - You can also use `OLD_IP` for single IP (backward compatibility)
   - **NEW_IP**: The new IP address to replace all old IPs with

## Getting Cloudflare API Credentials

1. Go to [Cloudflare Dashboard](https://dash.cloudflare.com/profile/api-tokens)
2. Find "Global API Key" section
3. Click "View" and copy your API key
4. Use your Cloudflare account email (the one you use to login)

## Usage

Run the script:
```bash
npm start
```

Or directly:
```bash
node index.js
```

## Output

The script will:
- List all zones in your account
- Show DNS records found in each zone
- Display which records are being updated
- Provide a summary at the end

## Example Output

```
🚀 Starting Cloudflare IP update process...

🔍 Looking for IPs: 192.168.1.100, 192.168.1.101, 10.0.0.1
🔄 Replacing with IP: 192.168.1.200

📡 Fetching all zones...
✅ Found 3 zone(s)

📋 Processing zone: example.com (abc123...)
   Progress: 1/3 (33%)
   Found 15 DNS record(s)
   🔄 Found 2 record(s) to update:
   ✅ Updated [A]: www.example.com
      192.168.1.100 → 192.168.1.200 (matched: 192.168.1.100)
   ✅ Updated [A]: api.example.com
      192.168.1.101 → 192.168.1.200 (matched: 192.168.1.101)

============================================================
📊 SUMMARY
============================================================
Total zones scanned: 3
Total DNS records scanned: 45
Total records updated: 2

📝 Updated records:
   1. [A] www.example.com (example.com)
      192.168.1.100 → 192.168.1.200
   2. [A] api.example.com (example.com)
      192.168.1.100 → 192.168.1.200

✅ Process completed successfully!
```

