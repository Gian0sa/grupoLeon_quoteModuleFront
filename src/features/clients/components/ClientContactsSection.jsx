import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Box,
  Flex,
  Grid,
  VStack,
  HStack,
  Text,
  Badge,
  Button,
  IconButton,
  Input,
  FormControl,
  FormLabel,
  Tooltip,
  useToast,
} from "@chakra-ui/react";
import {
  UserPlus,
  Pencil,
  UserX,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  X,
} from "lucide-react";
import { createClientUpdateRequest } from "../services/clientService";
import { computeContactDiff } from "../utils/clientUpdateDiff";
import { isSellerEmail, isSellerPhone } from "../utils/sellerContactDetector";

function getApiErrorMsg(err, fallback) {
  return (
    err?.response?.data?.message ||
    err?.response?.data?.error?.message?.value ||
    err?.response?.data?.error ||
    err?.message ||
    fallback
  );
}

/**
 * Tarjeta embebida de Personas de Contacto (ContactEmployees / OCPR) con la misma estética
 * limpia y moldeada que AddContactPersonModal, sin modificar AddContactPersonModal.
 * - Si el cliente tiene 0 contactos: muestra directo el formulario limpio de 4 campos.
 * - Si ya tiene contactos: muestra la lista limpia + botón "+ Nuevo", lápiz ✏️, desactivar y eliminar.
 */
export default function ClientContactsSection({
  cardCode,
  sapProfile,
  onProfileSynced,
  compact = false,
}) {
  const toast = useToast();

  const contactsList = useMemo(() => {
    const raw = sapProfile?.ContactEmployees;
    return Array.isArray(raw) ? raw : [];
  }, [sapProfile]);

  // Vistas inline: 'LIST' | 'NEW' | 'EDIT' | 'CONFIRM'
  const [mode, setMode] = useState(() => (contactsList.length > 0 ? "LIST" : "NEW"));
  const [confirmKind, setConfirmKind] = useState("ADD"); // 'ADD' | 'EDIT' | 'DEACTIVATE' | 'DELETE'
  const [editingContact, setEditingContact] = useState(null);
  const [isEditUnlocked, setIsEditUnlocked] = useState(false);
  const [targetContact, setTargetContact] = useState(null);

  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");
  const [email, setEmail] = useState("");

  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const resolvedCardCode = sapProfile?.CardCode || cardCode || "";
  const initializedCardRef = useRef("");

  // Sincronizar vista inicial cuando carga el perfil SAP del cliente
  useEffect(() => {
    if (!sapProfile || !resolvedCardCode) return;
    if (initializedCardRef.current !== resolvedCardCode) {
      initializedCardRef.current = resolvedCardCode;
      setMode(contactsList.length > 0 ? "LIST" : "NEW");
      setConfirmKind("ADD");
      setEditingContact(null);
      setIsEditUnlocked(false);
      setTargetContact(null);
      setName("");
      setPosition("");
      setMobilePhone("");
      setEmail("");
      setErrorMsg("");
      setIsSaving(false);
    }
  }, [resolvedCardCode, sapProfile, contactsList.length]);

  const hasBpPhone = Boolean(sapProfile?.Phone1 || sapProfile?.Cellular);
  const hasBpEmail = Boolean(sapProfile?.EmailAddress);

  const clearForm = () => {
    setName("");
    setPosition("");
    setMobilePhone("");
    setEmail("");
    setErrorMsg("");
  };

  const openNewForm = () => {
    clearForm();
    setEditingContact(null);
    setTargetContact(null);
    setIsEditUnlocked(true);
    setMode("NEW");
  };

  const openEditForm = (contact, unlockImmediately = false) => {
    setErrorMsg("");
    setTargetContact(null);
    setEditingContact(contact);
    setIsEditUnlocked(Boolean(unlockImmediately));
    setName(String(contact?.Name || "").toUpperCase());
    setPosition(String(contact?.Position || "").toUpperCase());
    setMobilePhone(String(contact?.MobilePhone || contact?.Phone1 || ""));
    setEmail(String(contact?.E_Mail || ""));
    setMode("EDIT");
  };

  const openDeactivateConfirm = (contact) => {
    setErrorMsg("");
    setEditingContact(null);
    setIsEditUnlocked(false);
    setTargetContact(contact);
    setConfirmKind("DEACTIVATE");
    setMode("CONFIRM");
  };

  const openDeleteConfirm = (contact) => {
    setErrorMsg("");
    setEditingContact(null);
    setIsEditUnlocked(false);
    setTargetContact(contact);
    setConfirmKind("DELETE");
    setMode("CONFIRM");
  };

  const editDiff = useMemo(() => {
    if (!editingContact) {
      return { changed: false, diffItems: [], contactPayload: null };
    }
    return computeContactDiff(editingContact, {
      InternalCode: editingContact.InternalCode,
      Name: name.trim().toUpperCase(),
      Position: position.trim().toUpperCase(),
      MobilePhone: mobilePhone.trim(),
      Phone1: editingContact.Phone1 || "",
      E_Mail: email.trim(),
    });
  }, [editingContact, name, position, mobilePhone, email]);

  const handleProceedToConfirm = () => {
    setErrorMsg("");
    if (!resolvedCardCode) {
      setErrorMsg("Primero debes seleccionar un cliente válido.");
      return;
    }

    const cleanName = name.trim().toUpperCase();
    const cleanMobile = mobilePhone.trim();
    const cleanEmail = email.trim();

    if (!cleanName) {
      setErrorMsg("Ingresa los nombres y apellidos de la persona de contacto.");
      return;
    }
    if (!cleanMobile && !(mode === "EDIT" && editingContact?.Phone1)) {
      setErrorMsg("El celular de contacto es obligatorio para SAP B1.");
      return;
    }
    if (!hasBpEmail && !cleanEmail) {
      setErrorMsg(
        "Este cliente antiguo no tiene correo en su ficha SAP; ingresa el Email de Contacto para guardarlo."
      );
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("El correo electrónico ingresado no tiene un formato válido.");
      return;
    }

    if (mode === "EDIT") {
      if (!isEditUnlocked) {
        setErrorMsg("Pulsa el botón Editar (✏️) para modificar los campos.");
        return;
      }
      if (!editDiff.changed) {
        setErrorMsg("No se detectaron cambios respecto a los datos actuales en SAP.");
        return;
      }
      setConfirmKind("EDIT");
    } else {
      setConfirmKind("ADD");
    }
    setMode("CONFIRM");
  };

  const handleConfirmSend = async () => {
    setErrorMsg("");
    setIsSaving(true);
    try {
      if (confirmKind === "DEACTIVATE" && targetContact) {
        const res = await createClientUpdateRequest(resolvedCardCode, {
          requestType: "DEACTIVATE_CONTACT",
          proposedChanges: {
            contact: {
              InternalCode: targetContact.InternalCode,
              Name: targetContact.Name,
              Active: "tNO",
            },
          },
          applyImmediately: true,
        });
        const nextContacts = res?.profile?.ContactEmployees || [];
        if (res?.profile && typeof onProfileSynced === "function") {
          onProfileSynced(res.profile);
        }
        toast({
          title: "Contacto desactivado en SAP",
          description: `${targetContact.Name} quedó inactivo (Active: tNO) sin borrar historial.`,
          status: "success",
          duration: 3500,
          isClosable: true,
        });
        setTargetContact(null);
        clearForm();
        setMode(nextContacts.length > 0 ? "LIST" : "NEW");
        return;
      }

      if (confirmKind === "DELETE" && targetContact) {
        const res = await createClientUpdateRequest(resolvedCardCode, {
          requestType: "DELETE_CONTACT",
          proposedChanges: {
            contact: {
              InternalCode: targetContact.InternalCode,
              Name: targetContact.Name,
            },
          },
          applyImmediately: true,
        });
        const nextContacts = res?.profile?.ContactEmployees || [];
        if (res?.profile && typeof onProfileSynced === "function") {
          onProfileSynced(res.profile);
        }
        toast({
          title: "Contacto eliminado de SAP",
          description: `${targetContact.Name} fue eliminado permanentemente de SAP B1.`,
          status: "success",
          duration: 3500,
          isClosable: true,
        });
        setTargetContact(null);
        clearForm();
        setMode(nextContacts.length > 0 ? "LIST" : "NEW");
        return;
      }

      const cleanName = name.trim().toUpperCase();
      const cleanPos = position.trim().toUpperCase();
      const cleanMobile = mobilePhone.trim();
      const cleanEmail = email.trim();

      if (confirmKind === "EDIT" && editingContact) {
        const res = await createClientUpdateRequest(resolvedCardCode, {
          requestType: "UPDATE_CONTACT",
          proposedChanges: {
            contact: editDiff.contactPayload,
          },
          applyImmediately: true,
        });
        if (res?.profile && typeof onProfileSynced === "function") {
          onProfileSynced(res.profile);
        }
        toast({
          title: "Contacto actualizado en SAP B1",
          description: `${cleanName} fue actualizado correctamente en SAP.`,
          status: "success",
          duration: 3500,
          isClosable: true,
        });
        setEditingContact(null);
        setIsEditUnlocked(false);
        clearForm();
        setMode("LIST");
        return;
      }

      const res = await createClientUpdateRequest(resolvedCardCode, {
        requestType: "ADD_CONTACT",
        proposedChanges: {
          contact: {
            Name: cleanName,
            Position: cleanPos,
            MobilePhone: cleanMobile,
            E_Mail: cleanEmail,
          },
        },
        applyImmediately: true,
      });
      if (res?.profile && typeof onProfileSynced === "function") {
        onProfileSynced(res.profile);
      }
      toast({
        title: "Contacto guardado en SAP B1",
        description: `${cleanName} quedó registrado en ContactEmployees.`,
        status: "success",
        duration: 3500,
        isClosable: true,
      });
      clearForm();
      setMode("LIST");
    } catch (err) {
      setErrorMsg(getApiErrorMsg(err, "No se pudo completar la operación en SAP B1."));
    } finally {
      setIsSaving(false);
    }
  };

  const fieldsReadOnly = mode === "EDIT" && !isEditUnlocked;
  const inputAppearance = fieldsReadOnly
    ? {
        bg: "gray.100",
        color: "gray.600",
        borderColor: "gray.200",
        isReadOnly: true,
        cursor: "not-allowed",
        _focus: { borderColor: "gray.200", boxShadow: "none" },
      }
    : {
        bg: "white",
        color: "gray.900",
        borderColor: mode === "EDIT" ? "green.400" : "gray.200",
        isReadOnly: false,
        _focus: { borderColor: "#166534", boxShadow: "0 0 0 1px #166534" },
      };

  const isDestructive = confirmKind === "DEACTIVATE" || confirmKind === "DELETE";

  return (
    <VStack align="stretch" spacing={2.5}>
      {errorMsg && (
        <Box p={2.5} bg="#fef2f2" border="1px solid #fecaca" borderRadius="lg">
          <Text fontSize="xs" color="#991b1b" fontWeight="700">
            ⚠️ {errorMsg}
          </Text>
        </Box>
      )}

      {(!hasBpPhone || !hasBpEmail) && mode !== "LIST" && !isDestructive && (
        <Box p={2.5} bg="#fffbeb" border="1px solid #fde68a" borderRadius="lg">
          <Text fontSize="11px" color="#92400e" fontWeight="600">
            💡 Este cliente antiguo tiene vacío el {!hasBpPhone ? "teléfono" : ""}
            {!hasBpPhone && !hasBpEmail ? " y " : ""}
            {!hasBpEmail ? "correo" : ""} principal en SAP; se completará automáticamente con estos datos para que SAP permita el registro.
          </Text>
        </Box>
      )}

      {mode === "LIST" && (
        <Box
          p={3.5}
          bg="white"
          borderRadius="xl"
          border="1px solid"
          borderColor="gray.200"
          boxShadow="xs"
        >
          <Flex justify="space-between" align="center" mb={3} gap={2}>
            <VStack align="start" spacing={0}>
              <Text fontSize="11px" fontWeight="800" color="#166534" textTransform="uppercase">
                Contactos Registrados en SAP ({contactsList.length})
              </Text>
              <Text fontSize="11px" color="gray.500">
                Toca uno para verlo, pulsa ✏️ para editar o &quot;+ Nuevo&quot; para registrar otro.
              </Text>
            </VStack>
            <Button
              size="xs"
              bg="#166534"
              color="white"
              _hover={{ bg: "#14532d" }}
              leftIcon={<UserPlus size={12} />}
              onClick={openNewForm}
              flexShrink={0}
            >
              + Nuevo
            </Button>
          </Flex>

          <VStack
            align="stretch"
            spacing={2}
            maxH={compact ? "195px" : "235px"}
            overflowY="auto"
            pr={1}
          >
            {contactsList.map((c, idx) => {
              const isInactive = String(c.Active || "").toUpperCase() === "TNO";
              const contactPhone = c.MobilePhone || c.Phone1 || "";
              const hasSellerContactData =
                isSellerEmail(c.E_Mail) || isSellerPhone(contactPhone);

              return (
                <Flex
                  key={c.InternalCode ?? `${c.Name}-${idx}`}
                  p={2.5}
                  borderRadius="lg"
                  bg={hasSellerContactData ? "#fffbeb" : "gray.100"}
                  border="1px solid"
                  borderColor={hasSellerContactData ? "#fcd34d" : "gray.200"}
                  _hover={{
                    borderColor: hasSellerContactData ? "#f59e0b" : "green.400",
                    bg: hasSellerContactData ? "#fef3c7" : "gray.50",
                  }}
                  justify="space-between"
                  align="center"
                  gap={2}
                  cursor="pointer"
                  onClick={() => openEditForm(c, false)}
                >
                  <VStack align="start" spacing={0.5} minW="0" flex="1">
                    <HStack spacing={1.5} flexWrap="wrap">
                      <Text
                        fontSize="xs"
                        fontWeight="800"
                        color={isInactive ? "gray.500" : "gray.800"}
                        textDecoration={isInactive ? "line-through" : "none"}
                      >
                        {c.Name || `Contacto #${c.InternalCode ?? ""}`}
                      </Text>
                      {c.Position && (
                        <Badge fontSize="9px" colorScheme="gray" variant="subtle">
                          {c.Position}
                        </Badge>
                      )}
                      {isInactive && (
                        <Badge fontSize="9px" colorScheme="red" variant="subtle">
                          Inactivo
                        </Badge>
                      )}
                      {hasSellerContactData && (
                        <Badge
                          fontSize="9px"
                          bg="#fef3c7"
                          color="#92400e"
                          border="1px solid"
                          borderColor="#fcd34d"
                        >
                          Dato de vendedor
                        </Badge>
                      )}
                    </HStack>
                    <Text fontSize="11px" color="gray.600" noOfLines={1}>
                      {[contactPhone, c.E_Mail].filter(Boolean).join(" • ") ||
                        "Sin celular ni correo registrado"}
                    </Text>
                  </VStack>

                  <HStack spacing={1} flexShrink={0} onClick={(ev) => ev.stopPropagation()}>
                    <Tooltip
                      label={isInactive ? "Editar y reactivar" : "Editar con lápiz"}
                      hasArrow
                    >
                      <IconButton
                        aria-label="Editar contacto"
                        icon={<Pencil size={13} />}
                        size="xs"
                        bg="white"
                        color="gray.700"
                        border="1px solid"
                        borderColor="gray.300"
                        _hover={{ bg: "green.600", color: "white", borderColor: "green.600" }}
                        onClick={() => openEditForm(c, true)}
                      />
                    </Tooltip>
                    {!isInactive && (
                      <Tooltip label="Desactivar contacto en SAP (Active: tNO)" hasArrow>
                        <IconButton
                          aria-label="Desactivar contacto"
                          icon={<UserX size={13} />}
                          size="xs"
                          bg="white"
                          color="red.600"
                          border="1px solid"
                          borderColor="red.200"
                          _hover={{ bg: "red.600", color: "white", borderColor: "red.600" }}
                          onClick={() => openDeactivateConfirm(c)}
                        />
                      </Tooltip>
                    )}
                    {c.InternalCode !== null && c.InternalCode !== undefined && (
                      <Tooltip
                        label="Eliminar permanentemente de SAP (solo si no tiene documentos)"
                        hasArrow
                      >
                        <IconButton
                          aria-label="Eliminar contacto"
                          icon={<Trash2 size={13} />}
                          size="xs"
                          bg="white"
                          color="red.700"
                          border="1px solid"
                          borderColor="red.200"
                          _hover={{ bg: "red.700", color: "white", borderColor: "red.700" }}
                          onClick={() => openDeleteConfirm(c)}
                        />
                      </Tooltip>
                    )}
                  </HStack>
                </Flex>
              );
            })}
          </VStack>
        </Box>
      )}

      {(mode === "NEW" || mode === "EDIT") && (
        <Box
          p={3.5}
          bg="white"
          borderRadius="xl"
          border={mode === "EDIT" && isEditUnlocked ? "1.5px solid" : "1px solid"}
          borderColor={mode === "EDIT" && isEditUnlocked ? "green.500" : "gray.200"}
          boxShadow="xs"
        >
          <Flex justify="space-between" align="center" mb={3} gap={2} wrap="wrap">
            <HStack spacing={1.5}>
              {contactsList.length > 0 && (
                <IconButton
                  aria-label="Volver a contactos"
                  icon={<ArrowLeft size={13} />}
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setErrorMsg("");
                    setMode("LIST");
                  }}
                />
              )}
              <Text fontSize="11px" fontWeight="800" color="#166534" textTransform="uppercase">
                {mode === "EDIT"
                  ? isEditUnlocked
                    ? "Editando Persona de Contacto"
                    : "Persona de Contacto (Solo Lectura)"
                  : "Persona de Contacto en la Empresa (ContactEmployees)"}
              </Text>
            </HStack>

            {mode === "EDIT" && (
              <HStack spacing={1.5}>
                {!isEditUnlocked ? (
                  <Button
                    size="xs"
                    leftIcon={<Pencil size={12} />}
                    colorScheme="green"
                    variant="outline"
                    onClick={() => {
                      setIsEditUnlocked(true);
                      setErrorMsg("");
                    }}
                  >
                    Editar
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    variant="ghost"
                    colorScheme="gray"
                    leftIcon={<X size={12} />}
                    onClick={() => editingContact && openEditForm(editingContact, false)}
                  >
                    Cancelar edición
                  </Button>
                )}
              </HStack>
            )}
          </Flex>

          <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)" }} gap={3}>
            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                Nombres y Apellidos
              </FormLabel>
              <Input
                size="sm"
                borderRadius="md"
                textTransform="uppercase"
                placeholder="KEVIN MORI"
                maxLength={50}
                value={name}
                onChange={(e) => {
                  if (fieldsReadOnly) return;
                  setName(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                {...inputAppearance}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                Cargo / Posición
              </FormLabel>
              <Input
                size="sm"
                borderRadius="md"
                textTransform="uppercase"
                placeholder="JEFE DE COMPRAS"
                maxLength={90}
                value={position}
                onChange={(e) => {
                  if (fieldsReadOnly) return;
                  setPosition(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                {...inputAppearance}
              />
            </FormControl>

            <FormControl isRequired>
              <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                Celular de Contacto
              </FormLabel>
              <Input
                size="sm"
                borderRadius="md"
                placeholder="905468311"
                maxLength={20}
                value={mobilePhone}
                onChange={(e) => {
                  if (fieldsReadOnly) return;
                  setMobilePhone(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                {...inputAppearance}
                {...(!fieldsReadOnly && isSellerPhone(mobilePhone)
                  ? { borderColor: "#f59e0b", bg: "#fffbeb" }
                  : {})}
              />
              {isSellerPhone(mobilePhone) && (
                <Text fontSize="10px" fontWeight="700" color="orange.700" mt={1}>
                  Dato de vendedor — reemplazar
                </Text>
              )}
            </FormControl>

            <FormControl isRequired={!hasBpEmail}>
              <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                Email de Contacto
              </FormLabel>
              <Input
                size="sm"
                type="email"
                borderRadius="md"
                placeholder="kmori@empresa.com"
                maxLength={100}
                value={email}
                onChange={(e) => {
                  if (fieldsReadOnly) return;
                  setEmail(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                {...inputAppearance}
                {...(!fieldsReadOnly && isSellerEmail(email)
                  ? { borderColor: "#f59e0b", bg: "#fffbeb" }
                  : {})}
              />
              {isSellerEmail(email) && (
                <Text fontSize="10px" fontWeight="700" color="orange.700" mt={1}>
                  Dato de vendedor — reemplazar
                </Text>
              )}
            </FormControl>
          </Grid>

          {(mode === "NEW" || (mode === "EDIT" && isEditUnlocked)) && (
            <Flex justify="flex-end" mt={3} gap={2}>
              {contactsList.length > 0 && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setErrorMsg("");
                    setMode("LIST");
                  }}
                >
                  Volver
                </Button>
              )}
              <Button
                size="xs"
                bg="#166534"
                color="white"
                _hover={{ bg: "#14532d" }}
                leftIcon={<CheckCircle2 size={13} />}
                fontWeight="800"
                onClick={handleProceedToConfirm}
              >
                {mode === "NEW" ? "Guardar Contacto en SAP" : "Confirmar Cambios de Contacto"}
              </Button>
            </Flex>
          )}
        </Box>
      )}

      {mode === "CONFIRM" && (
        <Box
          p={3.5}
          bg="white"
          borderRadius="xl"
          border="1.5px solid"
          borderColor={isDestructive ? "red.300" : "green.400"}
          boxShadow="xs"
        >
          <Text
            fontSize="11px"
            fontWeight="800"
            color={isDestructive ? "red.700" : "#166534"}
            textTransform="uppercase"
            mb={2.5}
          >
            {confirmKind === "DELETE"
              ? "Confirmar eliminación permanente en SAP"
              : confirmKind === "DEACTIVATE"
              ? "Confirmar desactivación segura (Active: tNO)"
              : confirmKind === "EDIT"
              ? "Confirmar cambios (Antes → Después)"
              : "Confirmar datos del nuevo contacto"}
          </Text>

          {confirmKind === "DELETE" && targetContact && (
            <Box p={2.5} bg="red.50" borderRadius="lg">
              <Text fontSize="xs" color="red.800" fontWeight="700">
                {targetContact.Name}
              </Text>
              <Text fontSize="11px" color="red.700" mt={0.5}>
                Se eliminará permanentemente de ContactEmployees en SAP B1. SAP solo permite eliminarlo si no tiene cotizaciones, pedidos o facturas asociadas.
              </Text>
            </Box>
          )}

          {confirmKind === "DEACTIVATE" && targetContact && (
            <Box p={2.5} bg="red.50" borderRadius="lg">
              <Text fontSize="xs" color="red.800" fontWeight="700">
                {targetContact.Name}
              </Text>
              <Text fontSize="11px" color="red.700" mt={0.5}>
                Se desactivará en SAP B1 (Active: tNO) conservando todos sus documentos históricos.
              </Text>
            </Box>
          )}

          {confirmKind === "ADD" && (
            <Grid templateColumns="repeat(2, 1fr)" gap={2} p={2.5} bg="green.50" borderRadius="lg">
              <Box>
                <Text fontSize="10px" color="gray.500" fontWeight="700">Nombres y Apellidos</Text>
                <Text fontSize="xs" color="gray.800" fontWeight="800">{name.trim().toUpperCase()}</Text>
              </Box>
              <Box>
                <Text fontSize="10px" color="gray.500" fontWeight="700">Cargo / Posición</Text>
                <Text fontSize="xs" color="gray.800" fontWeight="700">{position.trim().toUpperCase() || "—"}</Text>
              </Box>
              <Box>
                <Text fontSize="10px" color="gray.500" fontWeight="700">Celular</Text>
                <Text fontSize="xs" color="gray.800" fontWeight="700">{mobilePhone.trim()}</Text>
              </Box>
              <Box>
                <Text fontSize="10px" color="gray.500" fontWeight="700">Email</Text>
                <Text fontSize="xs" color="gray.800" fontWeight="700">{email.trim() || "—"}</Text>
              </Box>
            </Grid>
          )}

          {confirmKind === "EDIT" && (
            <VStack align="stretch" spacing={1.5} p={2.5} bg="green.50" borderRadius="lg">
              {editDiff.diffItems.map((d, i) => (
                <Text key={`${d.field}-${i}`} fontSize="xs" color="gray.700">
                  <strong>{d.label}:</strong>{" "}
                  <Box as="span" color="red.600" textDecoration="line-through">
                    {d.before || "(Vacío)"}
                  </Box>{" "}
                  →{" "}
                  <Box as="span" color="green.800" fontWeight="800">
                    {d.after || "(Vacío)"}
                  </Box>
                </Text>
              ))}
            </VStack>
          )}

          <Flex justify="flex-end" gap={2} mt={3}>
            <Button
              size="xs"
              variant="ghost"
              leftIcon={<ArrowLeft size={13} />}
              isDisabled={isSaving}
              onClick={() => {
                setErrorMsg("");
                setMode(
                  isDestructive ? "LIST" : confirmKind === "EDIT" ? "EDIT" : "NEW"
                );
              }}
            >
              Volver
            </Button>
            <Button
              size="xs"
              bg={isDestructive ? "red.600" : "#166534"}
              color="white"
              _hover={{ bg: isDestructive ? "red.700" : "#14532d" }}
              leftIcon={<CheckCircle2 size={14} />}
              fontWeight="800"
              isLoading={isSaving}
              loadingText={confirmKind === "DELETE" ? "Eliminando en SAP..." : "Guardando en SAP..."}
              onClick={handleConfirmSend}
            >
              {confirmKind === "DELETE"
                ? "Confirmar y Eliminar en SAP"
                : "Confirmar y Guardar en SAP"}
            </Button>
          </Flex>
        </Box>
      )}
    </VStack>
  );
}
