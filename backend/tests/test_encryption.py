import pytest
from unittest.mock import patch, MagicMock
from backend.auth.encryption import TokenEncryptor


class TestTokenEncryptor:
    """Test token encryption/decryption"""
    
    def test_encrypt_and_decrypt(self):
        encryptor = TokenEncryptor(master_password='test_password')
        token = 'my_secret_refresh_token'
        
        encrypted = encryptor.encrypt(token)
        decrypted = encryptor.decrypt(encrypted)
        
        assert decrypted == token
    
    def test_different_passwords_fail(self):
        encryptor1 = TokenEncryptor(master_password='password1')
        encryptor2 = TokenEncryptor(master_password='password2')
        
        token = 'secret_token'
        encrypted = encryptor1.encrypt(token)
        
        with pytest.raises(Exception):
            encryptor2.decrypt(encrypted)
    
    def test_encrypted_output_differs_from_input(self):
        encryptor = TokenEncryptor(master_password='test_password')
        token = 'test_token'
        
        encrypted = encryptor.encrypt(token)
        assert encrypted != token
    
    def test_same_token_different_encryptions(self):
        """Each encryption should produce different output (for security)"""
        encryptor = TokenEncryptor(master_password='test_password')
        token = 'test_token'
        
        encrypted1 = encryptor.encrypt(token)
        encrypted2 = encryptor.encrypt(token)
        
        # Should be different due to initialization vector
        assert encrypted1 != encrypted2
    
    def test_decrypt_returns_original(self):
        encryptor = TokenEncryptor(master_password='test_password')
        original = 'refresh_token_12345'
        
        encrypted = encryptor.encrypt(original)
        decrypted = encryptor.decrypt(encrypted)
        
        assert decrypted == original
    
    def test_empty_token(self):
        encryptor = TokenEncryptor(master_password='test_password')
        
        encrypted = encryptor.encrypt('')
        decrypted = encryptor.decrypt(encrypted)
        
        assert decrypted == ''
    
    def test_long_token(self):
        encryptor = TokenEncryptor(master_password='test_password')
        long_token = 'a' * 10000
        
        encrypted = encryptor.encrypt(long_token)
        decrypted = encryptor.decrypt(encrypted)
        
        assert decrypted == long_token

    @patch('backend.auth.encryption.os.getenv')
    @patch('hvac.Client')
    def test_vault_token_authentication(self, mock_client_cls, mock_getenv):
        # Setup getenv mocks
        mock_env = {
            'VAULT_ADDR': 'http://localhost:8200',
            'VAULT_TOKEN': 'test_token',
            'VAULT_ROLE_ID': '',
            'VAULT_SECRET_ID': '',
            'VAULT_MOUNT_POINT': 'secret',
            'VAULT_SECRET_PATH': 'musync',
            'VAULT_SECRET_KEY': 'MASTER_PASSWORD'
        }
        mock_getenv.side_effect = lambda k, default=None: mock_env.get(k, default)
        
        # Setup hvac Client mock
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_client.is_authenticated.return_value = True
        
        # Mock KV read response
        mock_client.secrets.kv.v2.read_secret_version.return_value = {
            'data': {
                'data': {
                    'MASTER_PASSWORD': 'vault_resolved_password'
                }
            }
        }
        
        encryptor = TokenEncryptor()
        assert encryptor.resolved_password == 'vault_resolved_password'
        mock_client.secrets.kv.v2.read_secret_version.assert_called_once_with(
            path='musync',
            mount_point='secret'
        )

    @patch('backend.auth.encryption.os.getenv')
    @patch('hvac.Client')
    def test_vault_approle_authentication(self, mock_client_cls, mock_getenv):
        mock_env = {
            'VAULT_ADDR': 'http://localhost:8200',
            'VAULT_TOKEN': '',
            'VAULT_ROLE_ID': 'role-id-123',
            'VAULT_SECRET_ID': 'secret-id-456',
            'VAULT_MOUNT_POINT': 'secret',
            'VAULT_SECRET_PATH': 'musync',
            'VAULT_SECRET_KEY': 'MASTER_PASSWORD'
        }
        mock_getenv.side_effect = lambda k, default=None: mock_env.get(k, default)
        
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_client.is_authenticated.return_value = True
        
        mock_client.secrets.kv.v2.read_secret_version.return_value = {
            'data': {
                'data': {
                    'MASTER_PASSWORD': 'vault_approle_password'
                }
            }
        }
        
        encryptor = TokenEncryptor()
        assert encryptor.resolved_password == 'vault_approle_password'
        mock_client.auth.approle.login.assert_called_once_with(
            role_id='role-id-123',
            secret_id='secret-id-456'
        )

    @patch('backend.auth.encryption.os.getenv')
    @patch('hvac.Client')
    def test_vault_fallback_on_failure(self, mock_client_cls, mock_getenv):
        mock_env = {
            'VAULT_ADDR': 'http://localhost:8200',
            'VAULT_TOKEN': 'test_token',
        }
        mock_getenv.side_effect = lambda k, default=None: mock_env.get(k, default)
        
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_client.is_authenticated.return_value = False  # Auth fails
        
        from backend.config import MASTER_PASSWORD
        encryptor = TokenEncryptor()
        assert encryptor.resolved_password == MASTER_PASSWORD
