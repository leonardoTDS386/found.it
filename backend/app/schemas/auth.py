from pydantic import EmailStr, field_validator
from sqlmodel import Field, SQLModel

from app.schemas.usuario import exigir_senha_forte


class LoginRequest(SQLModel):
    email: EmailStr
    senha: str


class RefreshRequest(SQLModel):
    refresh_token: str


class TokenResponse(SQLModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class PerguntaRequest(SQLModel):
    """Primeiro passo da recuperação: de qual conta é a pergunta?"""
    email: EmailStr


class PerguntaResponse(SQLModel):
    pergunta: str


class RedefinirSenhaRequest(SQLModel):
    """Segundo passo: resposta da pergunta de segurança e a nova senha."""
    email: EmailStr
    resposta: str = Field(min_length=1, max_length=100)
    nova_senha: str = Field(min_length=8, max_length=128)

    @field_validator("nova_senha")
    @classmethod
    def senha_forte(cls, valor: str) -> str:
        return exigir_senha_forte(valor)
