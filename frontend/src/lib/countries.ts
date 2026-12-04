export type LanguageOption = {
  code: string;
  name: string;
  nativeName?: string;
};

export type CountryOption = {
  code: string;
  name: string;
  flag: string;
  timezone: string;
  languages: string[];
};

export type UserLocale = {
  countryCode: string;
  countryName: string;
  flag: string;
  timezone: string;
  languageCode: string;
  languageName: string;
};

const LOCALE_STORAGE_KEY = 'dove.userLocale';

export const LANGUAGES: LanguageOption[] = [
  { code: 'en-US', name: 'English (US)', nativeName: 'English' },
  { code: 'en-GB', name: 'English (UK)', nativeName: 'English' },
  { code: 'fr-FR', name: 'French', nativeName: 'Français' },
  { code: 'es-ES', name: 'Spanish', nativeName: 'Español' },
  { code: 'pt-PT', name: 'Portuguese', nativeName: 'Português' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)', nativeName: 'Português' },
  { code: 'ar-SA', name: 'Arabic', nativeName: 'العربية' },
  { code: 'sw-KE', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'de-DE', name: 'German', nativeName: 'Deutsch' },
  { code: 'it-IT', name: 'Italian', nativeName: 'Italiano' },
  { code: 'nl-NL', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'zh-CN', name: 'Chinese (Mandarin)', nativeName: '中文' },
  { code: 'ja-JP', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko-KR', name: 'Korean', nativeName: '한국어' },
  { code: 'tr-TR', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'pl-PL', name: 'Polish', nativeName: 'Polski' },
  { code: 'ru-RU', name: 'Russian', nativeName: 'Русский' },
  { code: 'zu-ZA', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'yo-NG', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'ha-NG', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'am-ET', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'id-ID', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'ms-MY', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'vi-VN', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th-TH', name: 'Thai', nativeName: 'ไทย' },
  { code: 'sv-SE', name: 'Swedish', nativeName: 'Svenska' },
];

export const COUNTRIES: CountryOption[] = [
  { code: 'AF', name: 'Afghanistan', flag: '🇦🇫', timezone: 'Asia/Kabul', languages: ['en-US', 'ar-SA'] },
  { code: 'AL', name: 'Albania', flag: '🇦🇱', timezone: 'Europe/Tirane', languages: ['en-GB', 'it-IT'] },
  { code: 'DZ', name: 'Algeria', flag: '🇩🇿', timezone: 'Africa/Algiers', languages: ['ar-SA', 'fr-FR'] },
  { code: 'AD', name: 'Andorra', flag: '🇦🇩', timezone: 'Europe/Andorra', languages: ['es-ES', 'fr-FR'] },
  { code: 'AO', name: 'Angola', flag: '🇦🇴', timezone: 'Africa/Luanda', languages: ['pt-PT', 'en-GB'] },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷', timezone: 'America/Argentina/Buenos_Aires', languages: ['es-ES', 'en-US'] },
  { code: 'AM', name: 'Armenia', flag: '🇦🇲', timezone: 'Asia/Yerevan', languages: ['ru-RU', 'en-US'] },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', timezone: 'Australia/Sydney', languages: ['en-GB', 'en-US'] },
  { code: 'AT', name: 'Austria', flag: '🇦🇹', timezone: 'Europe/Vienna', languages: ['de-DE', 'en-GB'] },
  { code: 'AZ', name: 'Azerbaijan', flag: '🇦🇿', timezone: 'Asia/Baku', languages: ['tr-TR', 'ru-RU', 'en-US'] },
  { code: 'BS', name: 'Bahamas', flag: '🇧🇸', timezone: 'America/Nassau', languages: ['en-US'] },
  { code: 'BH', name: 'Bahrain', flag: '🇧🇭', timezone: 'Asia/Bahrain', languages: ['ar-SA', 'en-GB'] },
  { code: 'BD', name: 'Bangladesh', flag: '🇧🇩', timezone: 'Asia/Dhaka', languages: ['en-GB', 'hi-IN'] },
  { code: 'BB', name: 'Barbados', flag: '🇧🇧', timezone: 'America/Barbados', languages: ['en-GB'] },
  { code: 'BY', name: 'Belarus', flag: '🇧🇾', timezone: 'Europe/Minsk', languages: ['ru-RU', 'en-GB'] },
  { code: 'BE', name: 'Belgium', flag: '🇧🇪', timezone: 'Europe/Brussels', languages: ['fr-FR', 'nl-NL', 'de-DE'] },
  { code: 'BZ', name: 'Belize', flag: '🇧🇿', timezone: 'America/Belize', languages: ['en-US', 'es-ES'] },
  { code: 'BJ', name: 'Benin', flag: '🇧🇯', timezone: 'Africa/Porto-Novo', languages: ['fr-FR', 'yo-NG'] },
  { code: 'BT', name: 'Bhutan', flag: '🇧🇹', timezone: 'Asia/Thimphu', languages: ['en-GB'] },
  { code: 'BO', name: 'Bolivia', flag: '🇧🇴', timezone: 'America/La_Paz', languages: ['es-ES', 'en-US'] },
  { code: 'BA', name: 'Bosnia and Herzegovina', flag: '🇧🇦', timezone: 'Europe/Sarajevo', languages: ['en-GB', 'de-DE'] },
  { code: 'BW', name: 'Botswana', flag: '🇧🇼', timezone: 'Africa/Gaborone', languages: ['en-GB', 'en-US'] },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷', timezone: 'America/Sao_Paulo', languages: ['pt-BR', 'en-US'] },
  { code: 'BN', name: 'Brunei', flag: '🇧🇳', timezone: 'Asia/Brunei', languages: ['ms-MY', 'en-GB'] },
  { code: 'BG', name: 'Bulgaria', flag: '🇧🇬', timezone: 'Europe/Sofia', languages: ['en-GB', 'de-DE'] },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', timezone: 'Africa/Ouagadougou', languages: ['fr-FR'] },
  { code: 'BI', name: 'Burundi', flag: '🇧🇮', timezone: 'Africa/Bujumbura', languages: ['fr-FR', 'sw-KE'] },
  { code: 'KH', name: 'Cambodia', flag: '🇰🇭', timezone: 'Asia/Phnom_Penh', languages: ['en-US', 'fr-FR'] },
  { code: 'CM', name: 'Cameroon', flag: '🇨🇲', timezone: 'Africa/Douala', languages: ['fr-FR', 'en-GB'] },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', timezone: 'America/Toronto', languages: ['en-US', 'fr-FR'] },
  { code: 'CV', name: 'Cape Verde', flag: '🇨🇻', timezone: 'Atlantic/Cape_Verde', languages: ['pt-PT', 'en-GB'] },
  { code: 'CF', name: 'Central African Republic', flag: '🇨🇫', timezone: 'Africa/Bangui', languages: ['fr-FR'] },
  { code: 'TD', name: 'Chad', flag: '🇹🇩', timezone: 'Africa/Ndjamena', languages: ['fr-FR', 'ar-SA'] },
  { code: 'CL', name: 'Chile', flag: '🇨🇱', timezone: 'America/Santiago', languages: ['es-ES', 'en-US'] },
  { code: 'CN', name: 'China', flag: '🇨🇳', timezone: 'Asia/Shanghai', languages: ['zh-CN', 'en-US'] },
  { code: 'CO', name: 'Colombia', flag: '🇨🇴', timezone: 'America/Bogota', languages: ['es-ES', 'en-US'] },
  { code: 'KM', name: 'Comoros', flag: '🇰🇲', timezone: 'Indian/Comoro', languages: ['ar-SA', 'fr-FR'] },
  { code: 'CG', name: 'Congo', flag: '🇨🇬', timezone: 'Africa/Brazzaville', languages: ['fr-FR'] },
  { code: 'CD', name: 'Congo (DRC)', flag: '🇨🇩', timezone: 'Africa/Kinshasa', languages: ['fr-FR', 'sw-KE'] },
  { code: 'CR', name: 'Costa Rica', flag: '🇨🇷', timezone: 'America/Costa_Rica', languages: ['es-ES', 'en-US'] },
  { code: 'HR', name: 'Croatia', flag: '🇭🇷', timezone: 'Europe/Zagreb', languages: ['en-GB', 'de-DE'] },
  { code: 'CU', name: 'Cuba', flag: '🇨🇺', timezone: 'America/Havana', languages: ['es-ES', 'en-US'] },
  { code: 'CY', name: 'Cyprus', flag: '🇨🇾', timezone: 'Asia/Nicosia', languages: ['en-GB', 'tr-TR'] },
  { code: 'CZ', name: 'Czech Republic', flag: '🇨🇿', timezone: 'Europe/Prague', languages: ['en-GB', 'de-DE'] },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰', timezone: 'Europe/Copenhagen', languages: ['en-GB', 'sv-SE'] },
  { code: 'DJ', name: 'Djibouti', flag: '🇩🇯', timezone: 'Africa/Djibouti', languages: ['fr-FR', 'ar-SA'] },
  { code: 'DO', name: 'Dominican Republic', flag: '🇩🇴', timezone: 'America/Santo_Domingo', languages: ['es-ES', 'en-US'] },
  { code: 'EC', name: 'Ecuador', flag: '🇪🇨', timezone: 'America/Guayaquil', languages: ['es-ES', 'en-US'] },
  { code: 'EG', name: 'Egypt', flag: '🇪🇬', timezone: 'Africa/Cairo', languages: ['ar-SA', 'en-GB'] },
  { code: 'SV', name: 'El Salvador', flag: '🇸🇻', timezone: 'America/El_Salvador', languages: ['es-ES', 'en-US'] },
  { code: 'GQ', name: 'Equatorial Guinea', flag: '🇬🇶', timezone: 'Africa/Malabo', languages: ['es-ES', 'fr-FR', 'pt-PT'] },
  { code: 'ER', name: 'Eritrea', flag: '🇪🇷', timezone: 'Africa/Asmara', languages: ['ar-SA', 'en-GB'] },
  { code: 'EE', name: 'Estonia', flag: '🇪🇪', timezone: 'Europe/Tallinn', languages: ['en-GB', 'ru-RU'] },
  { code: 'SZ', name: 'Eswatini', flag: '🇸🇿', timezone: 'Africa/Mbabane', languages: ['en-GB', 'zu-ZA'] },
  { code: 'ET', name: 'Ethiopia', flag: '🇪🇹', timezone: 'Africa/Addis_Ababa', languages: ['am-ET', 'en-GB'] },
  { code: 'FJ', name: 'Fiji', flag: '🇫🇯', timezone: 'Pacific/Fiji', languages: ['en-GB', 'hi-IN'] },
  { code: 'FI', name: 'Finland', flag: '🇫🇮', timezone: 'Europe/Helsinki', languages: ['en-GB', 'sv-SE'] },
  { code: 'FR', name: 'France', flag: '🇫🇷', timezone: 'Europe/Paris', languages: ['fr-FR', 'en-GB'] },
  { code: 'GA', name: 'Gabon', flag: '🇬🇦', timezone: 'Africa/Libreville', languages: ['fr-FR'] },
  { code: 'GM', name: 'Gambia', flag: '🇬🇲', timezone: 'Africa/Banjul', languages: ['en-GB'] },
  { code: 'GE', name: 'Georgia', flag: '🇬🇪', timezone: 'Asia/Tbilisi', languages: ['en-GB', 'ru-RU'] },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', timezone: 'Europe/Berlin', languages: ['de-DE', 'en-GB'] },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭', timezone: 'Africa/Accra', languages: ['en-GB', 'en-US'] },
  { code: 'GR', name: 'Greece', flag: '🇬🇷', timezone: 'Europe/Athens', languages: ['en-GB', 'de-DE'] },
  { code: 'GT', name: 'Guatemala', flag: '🇬🇹', timezone: 'America/Guatemala', languages: ['es-ES', 'en-US'] },
  { code: 'GN', name: 'Guinea', flag: '🇬🇳', timezone: 'Africa/Conakry', languages: ['fr-FR'] },
  { code: 'GW', name: 'Guinea-Bissau', flag: '🇬🇼', timezone: 'Africa/Bissau', languages: ['pt-PT', 'fr-FR'] },
  { code: 'GY', name: 'Guyana', flag: '🇬🇾', timezone: 'America/Guyana', languages: ['en-US'] },
  { code: 'HT', name: 'Haiti', flag: '🇭🇹', timezone: 'America/Port-au-Prince', languages: ['fr-FR', 'en-US'] },
  { code: 'HN', name: 'Honduras', flag: '🇭🇳', timezone: 'America/Tegucigalpa', languages: ['es-ES', 'en-US'] },
  { code: 'HK', name: 'Hong Kong', flag: '🇭🇰', timezone: 'Asia/Hong_Kong', languages: ['zh-CN', 'en-GB'] },
  { code: 'HU', name: 'Hungary', flag: '🇭🇺', timezone: 'Europe/Budapest', languages: ['en-GB', 'de-DE'] },
  { code: 'IS', name: 'Iceland', flag: '🇮🇸', timezone: 'Atlantic/Reykjavik', languages: ['en-GB'] },
  { code: 'IN', name: 'India', flag: '🇮🇳', timezone: 'Asia/Kolkata', languages: ['hi-IN', 'en-GB'] },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩', timezone: 'Asia/Jakarta', languages: ['id-ID', 'en-US'] },
  { code: 'IR', name: 'Iran', flag: '🇮🇷', timezone: 'Asia/Tehran', languages: ['ar-SA', 'en-US'] },
  { code: 'IQ', name: 'Iraq', flag: '🇮🇶', timezone: 'Asia/Baghdad', languages: ['ar-SA', 'en-GB'] },
  { code: 'IE', name: 'Ireland', flag: '🇮🇪', timezone: 'Europe/Dublin', languages: ['en-GB'] },
  { code: 'IL', name: 'Israel', flag: '🇮🇱', timezone: 'Asia/Jerusalem', languages: ['en-US', 'ar-SA'] },
  { code: 'IT', name: 'Italy', flag: '🇮🇹', timezone: 'Europe/Rome', languages: ['it-IT', 'en-GB'] },
  { code: 'CI', name: 'Ivory Coast', flag: '🇨🇮', timezone: 'Africa/Abidjan', languages: ['fr-FR'] },
  { code: 'JM', name: 'Jamaica', flag: '🇯🇲', timezone: 'America/Jamaica', languages: ['en-US', 'en-GB'] },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', timezone: 'Asia/Tokyo', languages: ['ja-JP', 'en-US'] },
  { code: 'JO', name: 'Jordan', flag: '🇯🇴', timezone: 'Asia/Amman', languages: ['ar-SA', 'en-GB'] },
  { code: 'KZ', name: 'Kazakhstan', flag: '🇰🇿', timezone: 'Asia/Almaty', languages: ['ru-RU', 'en-US'] },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪', timezone: 'Africa/Nairobi', languages: ['sw-KE', 'en-GB'] },
  { code: 'KW', name: 'Kuwait', flag: '🇰🇼', timezone: 'Asia/Kuwait', languages: ['ar-SA', 'en-GB'] },
  { code: 'KG', name: 'Kyrgyzstan', flag: '🇰🇬', timezone: 'Asia/Bishkek', languages: ['ru-RU', 'en-US'] },
  { code: 'LA', name: 'Laos', flag: '🇱🇦', timezone: 'Asia/Vientiane', languages: ['th-TH', 'en-US'] },
  { code: 'LV', name: 'Latvia', flag: '🇱🇻', timezone: 'Europe/Riga', languages: ['en-GB', 'ru-RU'] },
  { code: 'LB', name: 'Lebanon', flag: '🇱🇧', timezone: 'Asia/Beirut', languages: ['ar-SA', 'fr-FR', 'en-US'] },
  { code: 'LS', name: 'Lesotho', flag: '🇱🇸', timezone: 'Africa/Maseru', languages: ['en-GB', 'zu-ZA'] },
  { code: 'LR', name: 'Liberia', flag: '🇱🇷', timezone: 'Africa/Monrovia', languages: ['en-US'] },
  { code: 'LY', name: 'Libya', flag: '🇱🇾', timezone: 'Africa/Tripoli', languages: ['ar-SA', 'en-GB'] },
  { code: 'LT', name: 'Lithuania', flag: '🇱🇹', timezone: 'Europe/Vilnius', languages: ['en-GB', 'ru-RU'] },
  { code: 'LU', name: 'Luxembourg', flag: '🇱🇺', timezone: 'Europe/Luxembourg', languages: ['fr-FR', 'de-DE', 'en-GB'] },
  { code: 'MG', name: 'Madagascar', flag: '🇲🇬', timezone: 'Indian/Antananarivo', languages: ['fr-FR', 'en-GB'] },
  { code: 'MW', name: 'Malawi', flag: '🇲🇼', timezone: 'Africa/Blantyre', languages: ['en-GB', 'en-US'] },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', timezone: 'Asia/Kuala_Lumpur', languages: ['ms-MY', 'en-GB', 'zh-CN'] },
  { code: 'MV', name: 'Maldives', flag: '🇲🇻', timezone: 'Indian/Maldives', languages: ['en-GB'] },
  { code: 'ML', name: 'Mali', flag: '🇲🇱', timezone: 'Africa/Bamako', languages: ['fr-FR'] },
  { code: 'MT', name: 'Malta', flag: '🇲🇹', timezone: 'Europe/Malta', languages: ['en-GB', 'it-IT'] },
  { code: 'MR', name: 'Mauritania', flag: '🇲🇷', timezone: 'Africa/Nouakchott', languages: ['ar-SA', 'fr-FR'] },
  { code: 'MU', name: 'Mauritius', flag: '🇲🇺', timezone: 'Indian/Mauritius', languages: ['en-GB', 'fr-FR'] },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽', timezone: 'America/Mexico_City', languages: ['es-ES', 'en-US'] },
  { code: 'MD', name: 'Moldova', flag: '🇲🇩', timezone: 'Europe/Chisinau', languages: ['ru-RU', 'en-GB'] },
  { code: 'MC', name: 'Monaco', flag: '🇲🇨', timezone: 'Europe/Monaco', languages: ['fr-FR', 'en-GB'] },
  { code: 'MN', name: 'Mongolia', flag: '🇲🇳', timezone: 'Asia/Ulaanbaatar', languages: ['en-US', 'ru-RU'] },
  { code: 'ME', name: 'Montenegro', flag: '🇲🇪', timezone: 'Europe/Podgorica', languages: ['en-GB'] },
  { code: 'MA', name: 'Morocco', flag: '🇲🇦', timezone: 'Africa/Casablanca', languages: ['ar-SA', 'fr-FR', 'es-ES'] },
  { code: 'MZ', name: 'Mozambique', flag: '🇲🇿', timezone: 'Africa/Maputo', languages: ['pt-PT', 'en-GB'] },
  { code: 'MM', name: 'Myanmar', flag: '🇲🇲', timezone: 'Asia/Yangon', languages: ['en-GB'] },
  { code: 'NA', name: 'Namibia', flag: '🇳🇦', timezone: 'Africa/Windhoek', languages: ['en-GB', 'de-DE'] },
  { code: 'NP', name: 'Nepal', flag: '🇳🇵', timezone: 'Asia/Kathmandu', languages: ['hi-IN', 'en-GB'] },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱', timezone: 'Europe/Amsterdam', languages: ['nl-NL', 'en-GB'] },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿', timezone: 'Pacific/Auckland', languages: ['en-GB', 'en-US'] },
  { code: 'NI', name: 'Nicaragua', flag: '🇳🇮', timezone: 'America/Managua', languages: ['es-ES', 'en-US'] },
  { code: 'NE', name: 'Niger', flag: '🇳🇪', timezone: 'Africa/Niamey', languages: ['fr-FR', 'ha-NG'] },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬', timezone: 'Africa/Lagos', languages: ['en-GB', 'yo-NG', 'ha-NG'] },
  { code: 'MK', name: 'North Macedonia', flag: '🇲🇰', timezone: 'Europe/Skopje', languages: ['en-GB'] },
  { code: 'NO', name: 'Norway', flag: '🇳🇴', timezone: 'Europe/Oslo', languages: ['en-GB', 'sv-SE'] },
  { code: 'OM', name: 'Oman', flag: '🇴🇲', timezone: 'Asia/Muscat', languages: ['ar-SA', 'en-GB'] },
  { code: 'PK', name: 'Pakistan', flag: '🇵🇰', timezone: 'Asia/Karachi', languages: ['en-GB', 'hi-IN'] },
  { code: 'PS', name: 'Palestine', flag: '🇵🇸', timezone: 'Asia/Gaza', languages: ['ar-SA', 'en-GB'] },
  { code: 'PA', name: 'Panama', flag: '🇵🇦', timezone: 'America/Panama', languages: ['es-ES', 'en-US'] },
  { code: 'PG', name: 'Papua New Guinea', flag: '🇵🇬', timezone: 'Pacific/Port_Moresby', languages: ['en-GB'] },
  { code: 'PY', name: 'Paraguay', flag: '🇵🇾', timezone: 'America/Asuncion', languages: ['es-ES'] },
  { code: 'PE', name: 'Peru', flag: '🇵🇪', timezone: 'America/Lima', languages: ['es-ES', 'en-US'] },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭', timezone: 'Asia/Manila', languages: ['en-US', 'es-ES'] },
  { code: 'PL', name: 'Poland', flag: '🇵🇱', timezone: 'Europe/Warsaw', languages: ['pl-PL', 'en-GB'] },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', timezone: 'Europe/Lisbon', languages: ['pt-PT', 'en-GB'] },
  { code: 'QA', name: 'Qatar', flag: '🇶🇦', timezone: 'Asia/Qatar', languages: ['ar-SA', 'en-GB'] },
  { code: 'RO', name: 'Romania', flag: '🇷🇴', timezone: 'Europe/Bucharest', languages: ['en-GB', 'fr-FR'] },
  { code: 'RU', name: 'Russia', flag: '🇷🇺', timezone: 'Europe/Moscow', languages: ['ru-RU', 'en-US'] },
  { code: 'RW', name: 'Rwanda', flag: '🇷🇼', timezone: 'Africa/Kigali', languages: ['en-GB', 'fr-FR', 'sw-KE'] },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', timezone: 'Asia/Riyadh', languages: ['ar-SA', 'en-US'] },
  { code: 'SN', name: 'Senegal', flag: '🇸🇳', timezone: 'Africa/Dakar', languages: ['fr-FR'] },
  { code: 'RS', name: 'Serbia', flag: '🇷🇸', timezone: 'Europe/Belgrade', languages: ['en-GB', 'ru-RU'] },
  { code: 'SL', name: 'Sierra Leone', flag: '🇸🇱', timezone: 'Africa/Freetown', languages: ['en-GB'] },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬', timezone: 'Asia/Singapore', languages: ['en-GB', 'zh-CN', 'ms-MY'] },
  { code: 'SK', name: 'Slovakia', flag: '🇸🇰', timezone: 'Europe/Bratislava', languages: ['en-GB', 'de-DE'] },
  { code: 'SI', name: 'Slovenia', flag: '🇸🇮', timezone: 'Europe/Ljubljana', languages: ['en-GB', 'de-DE'] },
  { code: 'SO', name: 'Somalia', flag: '🇸🇴', timezone: 'Africa/Mogadishu', languages: ['ar-SA', 'en-GB'] },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦', timezone: 'Africa/Johannesburg', languages: ['en-GB', 'zu-ZA'] },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷', timezone: 'Asia/Seoul', languages: ['ko-KR', 'en-US'] },
  { code: 'SS', name: 'South Sudan', flag: '🇸🇸', timezone: 'Africa/Juba', languages: ['en-GB', 'ar-SA'] },
  { code: 'ES', name: 'Spain', flag: '🇪🇸', timezone: 'Europe/Madrid', languages: ['es-ES', 'en-GB'] },
  { code: 'LK', name: 'Sri Lanka', flag: '🇱🇰', timezone: 'Asia/Colombo', languages: ['en-GB'] },
  { code: 'SD', name: 'Sudan', flag: '🇸🇩', timezone: 'Africa/Khartoum', languages: ['ar-SA', 'en-GB'] },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪', timezone: 'Europe/Stockholm', languages: ['sv-SE', 'en-GB'] },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭', timezone: 'Europe/Zurich', languages: ['de-DE', 'fr-FR', 'it-IT'] },
  { code: 'SY', name: 'Syria', flag: '🇸🇾', timezone: 'Asia/Damascus', languages: ['ar-SA'] },
  { code: 'TW', name: 'Taiwan', flag: '🇹🇼', timezone: 'Asia/Taipei', languages: ['zh-CN', 'en-US'] },
  { code: 'TZ', name: 'Tanzania', flag: '🇹🇿', timezone: 'Africa/Dar_es_Salaam', languages: ['sw-KE', 'en-GB'] },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭', timezone: 'Asia/Bangkok', languages: ['th-TH', 'en-US'] },
  { code: 'TG', name: 'Togo', flag: '🇹🇬', timezone: 'Africa/Lome', languages: ['fr-FR'] },
  { code: 'TT', name: 'Trinidad and Tobago', flag: '🇹🇹', timezone: 'America/Port_of_Spain', languages: ['en-US'] },
  { code: 'TN', name: 'Tunisia', flag: '🇹🇳', timezone: 'Africa/Tunis', languages: ['ar-SA', 'fr-FR'] },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷', timezone: 'Europe/Istanbul', languages: ['tr-TR', 'en-GB'] },
  { code: 'UG', name: 'Uganda', flag: '🇺🇬', timezone: 'Africa/Kampala', languages: ['en-GB', 'sw-KE'] },
  { code: 'UA', name: 'Ukraine', flag: '🇺🇦', timezone: 'Europe/Kyiv', languages: ['en-GB', 'ru-RU'] },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', timezone: 'Asia/Dubai', languages: ['ar-SA', 'en-GB'] },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', timezone: 'Europe/London', languages: ['en-GB'] },
  { code: 'US', name: 'United States', flag: '🇺🇸', timezone: 'America/New_York', languages: ['en-US', 'es-ES'] },
  { code: 'UY', name: 'Uruguay', flag: '🇺🇾', timezone: 'America/Montevideo', languages: ['es-ES', 'en-US'] },
  { code: 'UZ', name: 'Uzbekistan', flag: '🇺🇿', timezone: 'Asia/Tashkent', languages: ['ru-RU', 'en-US'] },
  { code: 'VE', name: 'Venezuela', flag: '🇻🇪', timezone: 'America/Caracas', languages: ['es-ES', 'en-US'] },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳', timezone: 'Asia/Ho_Chi_Minh', languages: ['vi-VN', 'en-US'] },
  { code: 'YE', name: 'Yemen', flag: '🇾🇪', timezone: 'Asia/Aden', languages: ['ar-SA'] },
  { code: 'ZM', name: 'Zambia', flag: '🇿🇲', timezone: 'Africa/Lusaka', languages: ['en-GB', 'en-US'] },
  { code: 'ZW', name: 'Zimbabwe', flag: '🇿🇼', timezone: 'Africa/Harare', languages: ['en-GB', 'en-US'] },
];

export function getSavedUserLocale(userId?: string): UserLocale | null {
  try {
    const key = userId ? `${LOCALE_STORAGE_KEY}.${userId}` : LOCALE_STORAGE_KEY;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserLocale>;
    if (parsed.countryCode && parsed.countryName && parsed.languageCode && parsed.languageName) {
      return {
        countryCode: parsed.countryCode,
        countryName: parsed.countryName,
        flag: parsed.flag ?? '🌍',
        timezone: parsed.timezone ?? 'UTC',
        languageCode: parsed.languageCode,
        languageName: parsed.languageName,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveUserLocale(locale: UserLocale, userId?: string): void {
  try {
    const serialized = JSON.stringify(locale);
    window.localStorage.setItem(LOCALE_STORAGE_KEY, serialized);
    if (userId) {
      window.localStorage.setItem(`${LOCALE_STORAGE_KEY}.${userId}`, serialized);
    }
  } catch {
    // ignore storage errors
  }
}
