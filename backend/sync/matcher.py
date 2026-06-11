from rapidfuzz import fuzz
import re
import requests
from PIL import Image
from io import BytesIO


def calculate_image_hash_similarity(url1: str, url2: str) -> float:
    """Calculate similarity between two image URLs using 8x8 average hashing (aHash)"""
    if not url1 or not url2:
        return 0.0
    try:
        headers = {'User-Agent': 'MuSync/2.0'}
        resp1 = requests.get(url1, timeout=1.5, headers=headers)
        resp2 = requests.get(url2, timeout=1.5, headers=headers)
        
        if resp1.status_code != 200 or resp2.status_code != 200:
            return 0.0
            
        img1 = Image.open(BytesIO(resp1.content))
        img2 = Image.open(BytesIO(resp2.content))
        
        try:
            resample_filter = Image.Resampling.LANCZOS
        except AttributeError:
            resample_filter = Image.LANCZOS
            
        # Convert to 8x8 grayscale and resize
        img1 = img1.convert('L').resize((8, 8), resample_filter)
        img2 = img2.convert('L').resize((8, 8), resample_filter)
        
        pixels1 = list(img1.getdata())
        avg1 = sum(pixels1) / len(pixels1) if pixels1 else 0
        hash1 = [p >= avg1 for p in pixels1]
        
        pixels2 = list(img2.getdata())
        avg2 = sum(pixels2) / len(pixels2) if pixels2 else 0
        hash2 = [p >= avg2 for p in pixels2]
        
        # Hamming similarity
        matching_bits = sum(1 for p1, p2 in zip(hash1, hash2) if p1 == p2)
        return matching_bits / 64.0
    except Exception:
        return 0.0


def normalize_text(text: str) -> str:
    """Normalize text for matching while preserving alphanumeric info"""
    if not text:
        return ""
    
    # Convert to lowercase
    text = text.lower()
    
    # Remove common separators but keep words
    text = re.sub(r'[^\w\s]', ' ', text)
    
    # Remove extra whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    
    return text


def extract_version_tags(title: str):
    """Identify version descriptors (e.g. live, remix, cover) and return a cleaned title along with detected tags."""
    if not title:
        return "", set()
    
    # Keyword taxonomy for version grouping
    keywords = {
        "live": ["live"],
        "remix": ["remix", "rmx"],
        "acoustic": ["acoustic", "unplugged"],
        "cover": ["cover"],
        "instrumental": ["instrumental", "karaoke"],
        "edit": ["radio edit", "edit", "single version"],
        "extended": ["extended", "club mix", "12\" mix"],
        "deluxe": ["deluxe"],
        "remaster": ["remaster", "remastered", "2011 remaster", "2009 remaster", "2020 remaster"]
    }
    
    detected_tags = set()
    title_lower = title.lower()
    
    # Detect tags present anywhere in the raw title
    for tag, words in keywords.items():
        for w in words:
            pattern = r'\b' + re.escape(w) + r'\b'
            if re.search(pattern, title_lower):
                detected_tags.add(tag)
                break
                
    cleaned = title
    all_words = []
    for words in keywords.values():
        all_words.extend(words)
        
    # Standardize and strip tags from the title
    for w in all_words:
        cleaned = re.sub(r'\s*\([^)]*?' + re.escape(w) + r'[^)]*?\)', '', cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r'\s*\[[^\]]*?' + re.escape(w) + r'[^\]]*?\]', '', cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r'\s*-\s*[^-\n]*?' + re.escape(w) + r'[^-\n]*?(?=\s|$)', '', cleaned, flags=re.IGNORECASE)
        
    # Strip guest references like (feat. X) or - feat. X or just feat. X
    cleaned = re.sub(r'\s*\([^)]*?\b(feat|ft)\b[^)]*?\)', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s*\[[^\]]*?\b(feat|ft)\b[^\]]*?\]', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s*-\s*\b(feat|ft)\b.*', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s+\b(feat|ft)\b.*', '', cleaned, flags=re.IGNORECASE)
    
    # Clean spacing and trailing characters
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    cleaned = re.sub(r'\s*[-:]+$', '', cleaned).strip()
    
    return cleaned, detected_tags


def calculate_artist_similarity(query_artists, candidate_artists) -> float:
    """Calculate artist list similarity score (0.0 - 1.0)"""
    if not query_artists or not candidate_artists:
        return 0.0
        
    # Standardize string inputs to lists
    if isinstance(query_artists, str):
        query_artists = [query_artists]
    if isinstance(candidate_artists, str):
        candidate_artists = [candidate_artists]
        
    # Normalize artist names
    q_artists = [normalize_text(a) for a in query_artists if a]
    c_artists = [normalize_text(a) for a in candidate_artists if a]
    
    if not q_artists or not c_artists:
        return 0.0
        
    scores = []
    for qa in q_artists:
        best_match = 0.0
        for ca in c_artists:
            score = fuzz.partial_ratio(qa, ca) / 100.0
            best_match = max(best_match, score)
        scores.append(best_match)
        
    return sum(scores) / len(scores) if scores else 0.0


def calculate_match_score(query_track, candidate_track, threshold: float = 0.90) -> float:
    """Calculate match score using weighted criteria and tag alignment constraints."""
    q_name = query_track.get('name', '')
    c_name = candidate_track.get('name', '')
    
    # 1. Title Cleanup
    q_clean, q_tags = extract_version_tags(q_name)
    c_clean, c_tags = extract_version_tags(c_name)
    
    # Title Score (50% weight)
    query_name_norm = normalize_text(q_clean)
    candidate_name_norm = normalize_text(c_clean)
    name_score = fuzz.token_sort_ratio(query_name_norm, candidate_name_norm) / 100.0
    
    # 2. Artist Score (25% weight)
    query_artists = query_track.get('artists', [])
    candidate_artists = candidate_track.get('artists', [])
    artist_score = calculate_artist_similarity(query_artists, candidate_artists)
    
    # 3. Album Score (proxy for matching cover art)
    q_album = normalize_text(query_track.get('album_name', ''))
    c_album = normalize_text(candidate_track.get('album_name', ''))
    has_album = bool(q_album and c_album)
    if has_album:
        album_score = fuzz.token_sort_ratio(q_album, c_album) / 100.0
    else:
        album_score = 0.0
        
    # 4. Duration Score
    q_dur = query_track.get('duration_ms', 0)
    c_dur = candidate_track.get('duration_ms', 0)
    has_duration = bool(q_dur > 0 and c_dur > 0)
    if has_duration:
        diff = abs(q_dur - c_dur)
        if diff < 5000:
            duration_score = 1.0
        elif diff < 15000:
            duration_score = 0.9
        elif diff < 30000:
            duration_score = 0.7
        elif diff < 60000:
            duration_score = 0.4
        else:
            duration_score = 0.1
    else:
        duration_score = 0.0
        
    # 5. Base weighted average (Dynamic weight distribution based on metadata availability)
    if has_album and has_duration:
        score = (
            (name_score * 0.50) +
            (artist_score * 0.30) +
            (album_score * 0.10) +
            (duration_score * 0.10)
        )
    elif has_album:
        score = (
            (name_score * 0.55) +
            (artist_score * 0.35) +
            (album_score * 0.10)
        )
    elif has_duration:
        score = (
            (name_score * 0.55) +
            (artist_score * 0.35) +
            (duration_score * 0.10)
        )
    else:
        score = (
            (name_score * 0.60) +
            (artist_score * 0.40)
        )
    
    # 5. Penalize critical tag mismatch (e.g. Studio vs Live/Remix/Cover)
    critical_tags = {"remix", "live", "acoustic", "instrumental", "cover"}
    q_critical = q_tags.intersection(critical_tags)
    c_critical = c_tags.intersection(critical_tags)
    
    if q_critical != c_critical:
        score -= 0.4
        if score < 0.0:
            score = 0.0
            
    # 6. Apply Official Video ATV Boost (for YouTube Music matches)
    if candidate_track.get('videoType') == 'MUSIC_VIDEO_TYPE_ATV':
        score += 0.05
        if score > 1.0:
            score = 1.0
            
    # 7. Apply hybrid image hash comparison if score falls in "Gray Zone" (0.75 <= score < 0.90)
    if 0.75 <= score < threshold:
        q_thumb = query_track.get('thumbnail_url')
        c_thumb = candidate_track.get('thumbnail_url')
        if q_thumb and c_thumb:
            img_similarity = calculate_image_hash_similarity(q_thumb, c_thumb)
            if img_similarity >= 0.85:
                score += 0.15
                if score > 1.0:
                    score = 1.0
            elif img_similarity < 0.50:
                score -= 0.20
                if score < 0.0:
                    score = 0.0
            
    return score



def find_best_match(query_track, search_results, threshold: float = 0.90):
    """Find the best match from candidate search results."""
    best_match = None
    best_score = 0.0
    
    for candidate in search_results:
        score = calculate_match_score(query_track, candidate, threshold)
        
        if score > best_score:
            best_score = score
            best_match = candidate
            
    return best_match if best_score >= threshold else None
