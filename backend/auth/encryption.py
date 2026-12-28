import base64
import os
import logging
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from backend.config import MASTER_PASSWORD

logger = logging.getLogger(__name__)


class TokenEncryptor:
    """Encrypt and decrypt OAuth tokens"""
    
    def __init__(self, master_password: str = None):
        self.resolved_password = master_password or self._resolve_master_password()
        self._init_fernet(self.resolved_password)
        
    def _init_fernet(self, password: str):
        # The app's former name. Changing it would make every stored sign-in unreadable.
        salt = b'musync_salt_2024'
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=100000,
        )
        key = base64.urlsafe_b64encode(kdf.derive(password.encode()))
        self.fernet = Fernet(key)
        
    def _resolve_master_password(self) -> str:
        """Dynamically fetch MASTER_PASSWORD from HashiCorp Vault if configured, otherwise fallback to local config"""
        vault_addr = os.getenv("VAULT_ADDR")
        if not vault_addr:
            return MASTER_PASSWORD
            
        logger.info(f"Initializing HashiCorp Vault connection to {vault_addr}")
        try:
            import hvac
            client = hvac.Client(url=vault_addr)
            
            # Auth step
            vault_token = os.getenv("VAULT_TOKEN")
            vault_role_id = os.getenv("VAULT_ROLE_ID")
            vault_secret_id = os.getenv("VAULT_SECRET_ID")
            
            if vault_role_id and vault_secret_id:
                logger.info("Authenticating with Vault using AppRole")
                client.auth.approle.login(role_id=vault_role_id, secret_id=vault_secret_id)
            elif vault_token:
                logger.info("Authenticating with Vault using Token")
                client.token = vault_token
            else:
                logger.warning("Vault configured but no authentication credentials (token or approle) provided")
                return MASTER_PASSWORD
                
            if not client.is_authenticated():
                logger.error("Vault authentication failed")
                return MASTER_PASSWORD
                
            mount_point = os.getenv("VAULT_MOUNT_POINT", "secret")
            secret_path = os.getenv("VAULT_SECRET_PATH", "arion")
            secret_key = os.getenv("VAULT_SECRET_KEY", "MASTER_PASSWORD")
            
            # Attempt read (KV v2 first, then KV v1)
            try:
                # KV v2
                read_response = client.secrets.kv.v2.read_secret_version(
                    path=secret_path,
                    mount_point=mount_point
                )
                password_val = read_response['data']['data'].get(secret_key)
            except Exception:
                # KV v1 fallback
                read_response = client.secrets.kv.v1.read_secret(
                    path=secret_path,
                    mount_point=mount_point
                )
                password_val = read_response['data'].get(secret_key)
                
            if password_val:
                logger.info("Successfully loaded MASTER_PASSWORD from Vault KV engine")
                return password_val
            else:
                logger.warning(f"Key '{secret_key}' not found in Vault secret '{mount_point}/{secret_path}'")
                
        except Exception as e:
            logger.error(f"Error fetching MASTER_PASSWORD from HashiCorp Vault: {e}")
            
        logger.warning("Using local fallback MASTER_PASSWORD configuration")
        return MASTER_PASSWORD
    
    def encrypt(self, token: str) -> str:
        """Encrypt a token string"""
        encrypted = self.fernet.encrypt(token.encode())
        return base64.urlsafe_b64encode(encrypted).decode()
    
    def decrypt(self, encrypted_token: str) -> str:
        """Decrypt a token string"""
        try:
            encrypted_bytes = base64.urlsafe_b64decode(encrypted_token)
            return self.fernet.decrypt(encrypted_bytes).decode()
        except Exception:
            # If decryption fails, try to re-resolve password once (dynamic rotation handling)
            logger.warning("Decryption failed. Attempting to refresh Vault secret...")
            new_password = self._resolve_master_password()
            if new_password != self.resolved_password:
                self.resolved_password = new_password
                self._init_fernet(new_password)
                encrypted_bytes = base64.urlsafe_b64decode(encrypted_token)
                return self.fernet.decrypt(encrypted_bytes).decode()
            raise

encryptor = TokenEncryptor()
