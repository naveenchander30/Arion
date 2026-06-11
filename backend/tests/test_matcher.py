import pytest
from backend.sync.matcher import (
    normalize_text,
    extract_version_tags,
    calculate_artist_similarity,
    calculate_match_score,
    find_best_match
)


class TestSuperMatcher:
    """Test matching algorithm improvements"""
    
    def test_normalize_text(self):
        assert normalize_text("Blinding Lights (Remastered)") == "blinding lights remastered"
        assert normalize_text("feat. Ariana Grande") == "feat ariana grande"
        assert normalize_text("Some-hyphenated_track!!") == "some hyphenated_track"

    def test_extract_version_tags(self):
        # Test Live
        clean, tags = extract_version_tags("Blinding Lights (Live at Wembley)")
        assert clean == "Blinding Lights"
        assert "live" in tags
        
        # Test Remix
        clean, tags = extract_version_tags("Save Your Tears (Remix) [feat. Ariana Grande]")
        assert clean == "Save Your Tears"
        assert "remix" in tags
        
        # Test Deluxe & Clean feat
        clean, tags = extract_version_tags("In Your Eyes - Deluxe feat. Kenny G")
        assert clean == "In Your Eyes"
        assert "deluxe" in tags

    def test_calculate_artist_similarity(self):
        # Exact match
        assert calculate_artist_similarity(["The Weeknd"], ["The Weeknd"]) == 1.0
        # Partial match - fuzzy due to name overlap calculation
        score = calculate_artist_similarity(["The Weeknd", "Ariana Grande"], ["The Weeknd"])
        assert 0.4 <= score <= 0.7
        # Mismatch
        assert calculate_artist_similarity(["The Weeknd"], ["Loi"]) < 0.2
        # String fallback
        assert calculate_artist_similarity("The Weeknd", "The Weeknd") == 1.0

    def test_calculate_match_score_version_penalty(self):
        query = {
            'name': "Creep (Live)",
            'artists': ["Radiohead"],
            'duration_ms': 240000,
            'album_name': "Pablo Honey"
        }
        
        # Candidate 1: Creep (Studio version) - Should be penalized
        studio_candidate = {
            'name': "Creep",
            'artists': ["Radiohead"],
            'duration_ms': 238600,
            'album_name': "Pablo Honey"
        }
        
        # Candidate 2: Creep (Live version) - Should match better
        live_candidate = {
            'name': "Creep (Live at the Hollywood Bowl)",
            'artists': ["Radiohead"],
            'duration_ms': 242000,
            'album_name': "Pablo Honey"
        }
        
        studio_score = calculate_match_score(query, studio_candidate)
        live_score = calculate_match_score(query, live_candidate)
        
        assert live_score > studio_score
        assert live_score >= 0.85
        assert studio_score < 0.65  # Heavy penalty due to live vs studio tags

    def test_calculate_match_score_atv_boost(self):
        query = {
            'name': "Blinding Lights",
            'artists': ["The Weeknd"],
            'duration_ms': 200000,
            'album_name': "After Hours"
        }
        
        # Let's introduce a slight mismatch (e.g. album name mismatch) so base score < 1.0
        # ATV (Audio Track Video - official track) - should get boosted
        atv_candidate = {
            'name': "Blinding Lights",
            'artists': ["The Weeknd"],
            'duration_ms': 200000,
            'album_name': "Different Album",
            'videoType': "MUSIC_VIDEO_TYPE_ATV"
        }
        
        # Standard video with same album name mismatch - should not get boosted
        video_candidate = {
            'name': "Blinding Lights",
            'artists': ["The Weeknd"],
            'duration_ms': 200000,
            'album_name': "Different Album",
            'videoType': "MUSIC_VIDEO_TYPE_OMV"
        }
        
        atv_score = calculate_match_score(query, atv_candidate)
        video_score = calculate_match_score(query, video_candidate)
        
        assert atv_score > video_score
