# Developer accounts for GT Campus Guess

Provider terms and limits checked December 8, 2026. Put project credentials in the gitignored `.env.local` at the repository root. The tracked template, `.env.example`, contains empty values.

| Service | Purpose | Free tier and limits | Needs card? | Status | Key location |
| --- | --- | --- | --- | --- | --- |
| Google Maps Platform | Guess map, interactive panoramas, still imagery and tiles | Monthly per billing account, per SKU: 10,000 Dynamic Maps loads, 5,000 Dynamic Street View panoramas, 10,000 Static Street View requests, 100,000 2D tile requests and 100,000 Street View tile requests. Street View Static metadata is free. [Pricing](https://developers.google.com/maps/billing-and-pricing/pricing) | Yes, active billing with a payment method | Needs owner | `.env.local` → `GOOGLE_MAPS_API_KEY` |
| Mapillary | Crowd-sourced street imagery and panoramas | Free API with rate limits. Tile limit is 50,000 requests/day per app, with additional abuse throttling possible. [FAQ](https://help.mapillary.com/hc/en-us/articles/8348198426396-Mapillary-FAQ) · [Tile rate limit](https://forum.mapillary.com/t/50-000-requests-day-rate-limit-scope/10644) | No | Needs owner | `.env.local` → `MAPILLARY_CLIENT_TOKEN` |
| Flickr API | Supplementary geotagged campus photos | New applications, including non-commercial ones, require a paid Flickr Pro account. [Flickr API help](https://www.flickrhelp.com/hc/en-us/articles/4404070036884-Flickr-API) | Paid subscription required unless already on Pro | Skipped | `.env.local` → `FLICKR_API_KEY`, `FLICKR_API_SECRET` if obtained later |
| Supabase Free | Optional Postgres, auth and file storage | Two active projects, 500 MB database per project, 1 GB file storage, 5 GB egress, 5 GB cached egress and 50,000 monthly active users. Projects pause after one week of inactivity. [Pricing](https://supabase.com/pricing) | No on Free | Skipped | Project Connect dialog for URL and publishable key |
| Cloudflare Pages Free | Optional static site hosting | 500 builds/month, one concurrent build, 25 MiB max per asset. [Limits](https://developers.cloudflare.com/pages/platform/limits/) | No on Free | Skipped | Git integration or dashboard Direct Upload |
| Cloudflare R2 | Optional object storage | Standard storage includes 10 GB-month, 1M Class A and 10M Class B operations/mo, with free internet egress. Usage above the allowance is billable. [Pricing](https://developers.cloudflare.com/r2/pricing/) | Billing checkout and payment method required | Skipped | Dashboard → R2 → Manage API Tokens if using S3 access |
| Vercel Hobby | Optional web hosting for a personal, non-commercial project | Includes 1M function invocations, 4 active CPU hours and 360 GB-hours provisioned memory. [Hobby limits](https://vercel.com/docs/plans/hobby) | No on Hobby | Skipped | Git integration, no app key required |

## Google Maps Platform

1. Sign in to the [Google Cloud project picker](https://console.cloud.google.com/projectselector2/home/dashboard). Choose **New Project**, enter **GT Campus Guess**, select the applicable organization or **No organization**, and click **Create**. Select the project in the top bar.
2. Open [Billing](https://console.cloud.google.com/billing). If needed, choose **Manage billing accounts → Create account**, select country, complete the payment profile in Google Cloud, and finish setup. Open **My projects**, find the new project, choose **Actions → Change billing**, select the billing account, and click **Set account**. [Link billing to a project](https://cloud.google.com/billing/docs/how-to/modify-project)
3. Go to **Billing → Budgets & alerts → Create budget**. Name it **GT Campus Guess**, choose **Monthly** and scope **Projects** to this project. Set a low **Specified amount**, such as **$5**. Under **Actions**, add actual-spend email thresholds at **50%, 90%, and 100%** and a **100% forecasted** alert. Enable email to the billing admins/users or select and verify your monitoring email channel. Click **Finish**. Budget emails can arrive after charges accrue. Google continues serving requests when a budget threshold is reached. [Budget setup](https://cloud.google.com/billing/docs/how-to/budgets)
4. Open [APIs & Services → Library](https://console.cloud.google.com/apis/library). Search for **Maps JavaScript API** (includes interactive Street View), **Street View Static API**, and **Map Tiles API**. Open each needed API and click **Enable**. Leave unused APIs disabled.
5. In [APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), choose **Create credentials → API key**, then open the key's settings. Under **Application restrictions**, choose **Websites**, click **Add**, and enter the exact development origin, for example `http://localhost:5173/*` if using Vite, and the exact HTTPS deployment hostname once known. Under **API restrictions**, choose **Restrict key**, select only the APIs that this browser key will call, and click **Save**. Use separate restricted keys for dev and production if both are active. For server-side Static or Tiles calls, use a separate API-restricted key with the server's fixed outbound IP if available. For public Static image URLs, use website and API restrictions and sign URLs server-side. [Key restrictions](https://developers.google.com/maps/api-security-best-practices)
6. Before using a key, open **APIs & Services → Enabled APIs & services → [API] → Quotas & System Limits** for each API. Locate each applicable daily quota, select it, click **Edit quotas**, enter the limit, submit the change, and confirm the effective value. Apply a low per-minute limit where available to limit bursts. Use these conservative starting values where the quota matches the billable unit.

   | API | Daily starting cap |
   | --- | --- |
   | Maps JavaScript API | 300 2D map loads/day. For Dynamic Street View, 150 panorama loads/day where a matching daily metric is editable. Use 150/day for any shared metric that reliably bounds both SKUs. |
   | Street View Static API | 300 image requests/day. If using signed URLs, reduce the unsigned request quota to zero where editable. |
   | Map Tiles API | 3,000 requests/day for 2D tiles and 3,000/day for Street View tiles if separately editable, or 3,000/day total if shared. Leave 3D unused. |

   Each proposed cap is below its allowance divided by 31. Verify the billing metric, project usage and any other projects sharing the billing account. If a matching daily quota is unavailable, keep that feature disabled for public traffic until a cap you can enforce is in place. Apply an app-side daily allowance and rate limits to server-controlled requests, and account for all clients and keys sharing the quota. Per-minute quota and budget alerts alone can still allow a bill. [Google's quota guidance](https://developers.google.com/maps/billing-and-pricing/manage-costs) · [JavaScript API quotas](https://developers.google.com/maps/documentation/javascript/usage-and-billing) · [Tile quotas](https://developers.google.com/maps/documentation/tile/usage-and-billing)
7. Save the browser key in `.env.local` as `GOOGLE_MAPS_API_KEY`. For the smoke test, make one GET to `https://maps.googleapis.com/maps/api/streetview/metadata?location=33.7756,-84.3963&key=<key>` from a referrer allowed for the key, or an authorized server with its own restricted key. Use a local test page or client and keep the full request URL out of browser address history and logs. Record the response status only. [Free Street View metadata](https://developers.google.com/maps/documentation/streetview/metadata)

### Before releasing the Google integration

- Verify the budget is project-scoped and alert emails reach the owner.
- Confirm every key has the appropriate application restriction and a minimal API list. Remove unused origins and credentials.
- Check effective daily quotas against current SKU allowances and other projects on the billing account. Review traffic and spend by SKU in the Maps and Billing dashboards after enabling the app.
- If usage spikes, disable the affected key or API promptly in Cloud Console and check billing again after reporting catches up.

## Mapillary

1. [Sign in or create a free Mapillary account](https://www.mapillary.com/) and complete any email verification.
2. Open the [developer dashboard](https://www.mapillary.com/dashboard/developers), select **Register application**, and name it **GT Campus Guess**. Describe it as a campus location guessing game using public street imagery. Use read access if the form offers a choice.
3. Copy the app's **Client Token** to `.env.local` as `MAPILLARY_CLIENT_TOKEN`. [MapillaryJS setup](https://github.com/mapillary/mapillary-js#getting-started)
4. Make one authenticated GET with `Authorization: OAuth <token>` to `https://graph.mapillary.com/images?fields=id,geometry,captured_at,is_pano&bbox=-84.4080,33.7690,-84.3860,33.7830&limit=2000`. Count the returned `data` rows and those where `is_pano` is true. If the response includes a next page, report the counts as first-page counts. Keep the token and any pagination URLs private. Campus counts are pending a token.

## Flickr

If you already have Flickr Pro, sign in and open [Flickr App Garden](https://www.flickr.com/services/apps/create/apply/). Choose **Apply for Non-Commercial Key**, describe the campus game, complete the form, and submit it. Save the returned key and secret in `.env.local` under the Flickr names in the table. Keep the secret server-side. [API terms](https://www.flickr.com/help/terms/api)

## Optional hosting and storage

- **Supabase Free.** Sign in to the [dashboard](https://supabase.com/dashboard), choose **New project**, select or create a Free organization, enter a project name, set a strong database password, choose a region, and click **Create new project**. Open **Connect** for project connection details if the game needs them. Store any local credentials only in `.env.local`.
- **Cloudflare Pages Free.** Sign in to the [dashboard](https://dash.cloudflare.com/), open **Workers & Pages → Create application → Pages**, and choose **Connect to Git** once the repo is published or **Direct Upload** when you have a built site. Select the repo and build output settings, or upload the built output, and deploy.
- **Cloudflare R2.** If you decide to enable usage-based billing yourself, open **Storage & databases → R2 → Overview** in the [dashboard](https://dash.cloudflare.com/), complete Cloudflare's checkout, then choose **Create bucket → Standard**. Use a bucket-scoped token only if S3-compatible access is needed. [R2 setup](https://developers.cloudflare.com/r2/get-started/)
- **Vercel Hobby.** [Sign up](https://vercel.com/signup) for **Hobby**, then choose **Add New → Project → Import Git Repository** once the repo is published. Check the framework and output settings, then click **Deploy**.
