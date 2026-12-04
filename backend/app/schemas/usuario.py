from datetime import date

from pydantic import EmailStr, field_validator
from sqlmodel import Field, SQLModel

from app.models.usuario import Perfil, UsuarioBase
from app.perguntas import PERGUNTAS_SEGURANCA
from app.security import normalizar_resposta


def exigir_senha_forte(valor: str) -> str:
    """Regra de senha usada no cadastro e na recuperação."""
    if not any(c.isalpha() for c in valor) or not any(c.isdigit() for c in valor):
        raise ValueError("A senha deve ter letras e números.")
    return valor


class UsuarioCreate(SQLModel):
    """Dados recebidos no cadastro (POST)."""
    nome: str = Field(min_length=3, max_length=150)
    email: EmailStr
    senha: str = Field(min_length=8, max_length=128)
    cpf: str | None = Field(default=None, max_length=14)
    telefone: str | None = Field(default=None, max_length=20)
    endereco: str | None = Field(default=None, max_length=255)
    pergunta_seguranca: str = Field(max_length=120)
    resposta_seguranca: str = Field(min_length=2, max_length=100)

    @field_validator("senha")
    @classmethod
    def senha_forte(cls, valor: str) -> str:
        return exigir_senha_forte(valor)

    @field_validator("pergunta_seguranca")
    @classmethod
    def pergunta_valida(cls, valor: str) -> str:
        if valor not in PERGUNTAS_SEGURANCA:
            raise ValueError("Escolha uma das perguntas de segurança disponíveis.")
        return valor

    @field_validator("resposta_seguranca")
    @classmethod
    def resposta_valida(cls, valor: str) -> str:
        if len(normalizar_resposta(valor)) < 2:
            raise ValueError("Informe uma resposta com pelo menos 2 letras ou números.")
        return valor


class UsuarioResponse(UsuarioBase):
    """O que a API devolve."""
    id: int
    perfil: Perfil
    criado_em: date