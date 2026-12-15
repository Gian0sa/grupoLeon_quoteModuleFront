import React, { useState, useEffect, useMemo } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  Box,
  Flex,
  Text,
  Input,
  FormControl,
  FormLabel,
  Grid,
  VStack,
  HStack,
  Button,
  IconButton,
  Badge,
  Tooltip,
  Spinner,
  useToast,
} from "@chakra-ui/react";
import {
  UserPlus,
  Pencil,
  UserX,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  Users,
  X,
} from "lucide-react";
import {
  fetchClientSapProfile,
  createClientUpdateRequest,
} from "../../clients/services/clientService";
import { computeContactDiff } from "../../clients/utils/clientUpdateDiff";

/**
 * Modal único para Personas de Contacto (ContactEmployees / OCPR) en SAP B1.
 * Flujo directo y simple:
 * - Si el cliente ya tiene contactos: lista limpia en gris + botón "+ Nuevo".
 * - Al elegir un contacto: 4 campos esenciales en gris (solo lectura) -> lápiz ✏️ desbloquea edición.
 * - Paso breve de confirmación antes de guardar directo en SAP B1.
 */
export default function AddContactPersonModal({
  isOpen,
  onClose,
  client,
  onSuccess,
  onClientSynced,
}) {
  const toast = useToast();

  const [sapProfile, setSapProfile] = useState(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  // Vistas del modal: 'LIST' | 'NEW' | 'EDIT' | 'CONFIRM'
  const [view, setView] = useState("NEW");
  const [confirmKind, setConfirmKind] = useState("ADD"); // 'ADD' | 'EDIT' | 'DEACTIVATE' | 'DELETE'
  const [editingContact, setEditingContact] = useState(null);
  const [isEditUnlocked, setIsEditUnlocked] = useState(false);
  const [deactivatingContact, setDeactivatingContact] = useState(null);
  const [deletingContact, setDeletingContact] = useState(null);

  // 4 campos esenciales
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");
  const [email, setEmail] = useState("");

  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const cardCode =
    client?.CardCode || client?.cardCode || client?.sapCode || client?.id || "";
  const cardName =
    sapProfile?.CardName ||
    client?.CardName ||
    client?.cardName ||
    client?.name ||
    "Cliente seleccionado";

  const clearFormFields = () => {
    setName("");
    setPosition("");
    setMobilePhone("");
    setEmail("");
    setErrorMsg("");
  };

  useEffect(() => {
    let active = true;
    if (!isOpen) return undefined;

    clearFormFields();
    setEditingContact(null);
    setDeactivatingContact(null);
    setDeletingContact(null);
    setIsEditUnlocked(false);
    setIsSaving(false);

    const localContacts =
      client?.raw?.ContactEmployees || client?.ContactEmployees || [];
    setView(Array.isArray(localContacts) && localContacts.length > 0 ? "LIST" : "NEW");

    if (!cardCode) {
      setSapProfile(null);
      return undefined;
    }

    setIsLoadingProfile(true);
    fetchClientSapProfile(cardCode)
      .then((res) => {
        if (!active) return;
        const prof = res?.profile || null;
        setSapProfile(prof);
        const liveContacts = Array.isArray(prof?.ContactEmployees)
          ? prof.ContactEmployees
          : [];
        setView(liveContacts.length > 0 ? "LIST" : "NEW");
      })
      .catch(() => {
        if (!active) return;
        setSapProfile(null);
      })
      .finally(() => {
        if (active) setIsLoadingProfile(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, cardCode]);

  const contactsList = useMemo(() => {
    const raw =
      sapProfile?.ContactEmployees ||
      client?.raw?.ContactEmployees ||
      client?.ContactEmployees ||
      [];
    return Array.isArray(raw) ? raw : [];
  }, [sapProfile, client]);

  const hasBpPhone = Boolean(
    sapProfile?.Phone1 ||
      sapProfile?.Cellular ||
      client?.Phone1 ||
      client?.Cellular ||
      client?.phone ||
      client?.raw?.Phone1 ||
      client?.raw?.Cellular
  );
  const hasBpEmail = Boolean(
    sapProfile?.EmailAddress ||
      client?.EmailAddress ||
      client?.E_Mail ||
      client?.email ||
      client?.raw?.EmailAddress ||
      client?.raw?.E_Mail
  );

  const openNewForm = () => {
    clearFormFields();
    setEditingContact(null);
    setDeactivatingContact(null);
    setDeletingContact(null);
    setIsEditUnlocked(true);
    setView("NEW");
  };

  const openEditForm = (contact, unlockImmediately = false) => {
    setErrorMsg("");
    setDeactivatingContact(null);
    setDeletingContact(null);
    setEditingContact(contact);
    setIsEditUnlocked(Boolean(unlockImmediately));
    setName(String(contact.Name || "").toUpperCase());
    setPosition(String(contact.Position || "").toUpperCase());
    setMobilePhone(String(contact.MobilePhone || contact.Phone1 || ""));
    setEmail(String(contact.E_Mail || ""));
    setView("EDIT");
  };

  const openDeactivateConfirm = (contact) => {
    setErrorMsg("");
    setEditingContact(null);
    setDeletingContact(null);
    setIsEditUnlocked(false);
    setDeactivatingContact(contact);
    setConfirmKind("DEACTIVATE");
    setView("CONFIRM");
  };

  const openDeleteConfirm = (contact) => {
    setErrorMsg("");
    setEditingContact(null);
    setDeactivatingContact(null);
    setIsEditUnlocked(false);
    setDeletingContact(contact);
    setConfirmKind("DELETE");
    setView("CONFIRM");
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

  const handleProceedToConfirm = (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    setErrorMsg("");

    if (!cardCode) {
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
    if (!cleanMobile && !(view === "EDIT" && editingContact?.Phone1)) {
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

    if (view === "EDIT") {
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

    setView("CONFIRM");
  };

  const handleConfirmSend = async () => {
    setErrorMsg("");
    setIsSaving(true);
    try {
      if (confirmKind === "DEACTIVATE" && deactivatingContact) {
        const res = await createClientUpdateRequest(cardCode, {
          requestType: "DEACTIVATE_CONTACT",
          proposedChanges: {
            contact: {
              InternalCode: deactivatingContact.InternalCode,
              Name: deactivatingContact.Name,
              Active: "tNO",
            },
          },
          applyImmediately: true,
        });

        if (res?.profile) {
          setSapProfile(res.profile);
          if (typeof onClientSynced === "function") {
            onClientSynced(res.profile, "");
          }
          toast({
            title: "Contacto desactivado en SAP",
            description: `${deactivatingContact.Name} quedó inactivo (Active: tNO) sin borrar historial.`,
            status: "success",
            duration: 3500,
            isClosable: true,
          });
          setDeactivatingContact(null);
          setView((res.profile.ContactEmployees || []).length > 0 ? "LIST" : "NEW");
        }
        return;
      }

      if (confirmKind === "DELETE" && deletingContact) {
        const res = await createClientUpdateRequest(cardCode, {
          requestType: "DELETE_CONTACT",
          proposedChanges: {
            contact: {
              InternalCode: deletingContact.InternalCode,
              Name: deletingContact.Name,
            },
          },
          applyImmediately: true,
        });

        if (res?.profile) {
          setSapProfile(res.profile);
          if (typeof onClientSynced === "function") {
            onClientSynced(res.profile, "");
          }
          toast({
            title: "Contacto eliminado de SAP",
            description: `${deletingContact.Name} fue eliminado permanentemente de SAP B1.`,
            status: "success",
            duration: 3500,
            isClosable: true,
          });
          setDeletingContact(null);
          setView((res.profile.ContactEmployees || []).length > 0 ? "LIST" : "NEW");
        }
        return;
      }

      const cleanName = name.trim().toUpperCase();
      const cleanPos = position.trim().toUpperCase();
      const cleanMobile = mobilePhone.trim();
      const cleanEmail = email.trim();

      if (confirmKind === "EDIT" && editingContact) {
        const res = await createClientUpdateRequest(cardCode, {
          requestType: "UPDATE_CONTACT",
          proposedChanges: {
            contact: editDiff.contactPayload,
          },
          applyImmediately: true,
        });

        if (res?.profile) {
          if (typeof onClientSynced === "function") {
            onClientSynced(res.profile, cleanName);
          }
          toast({
            title: "Contacto actualizado en SAP B1",
            description: `${cleanName} fue actualizado correctamente en SAP.`,
            status: "success",
            duration: 3500,
            isClosable: true,
          });
          onClose();
        }
        return;
      }

      // confirmKind === 'ADD'
      const res = await createClientUpdateRequest(cardCode, {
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

      if (res?.profile) {
        if (typeof onClientSynced === "function") {
          onClientSynced(res.profile, cleanName);
        } else if (typeof onSuccess === "function") {
          onSuccess({
            contact: { Name: cleanName },
            contactPerson: cleanName,
            contactEmployees: res.profile.ContactEmployees,
            Phone1: res.profile.Phone1,
            Cellular: res.profile.Cellular,
            EmailAddress: res.profile.EmailAddress,
            message: `${cleanName} guardado en SAP B1 y seleccionado para esta cotización.`,
          });
        }
        toast({
          title: "Contacto guardado en SAP B1",
          description: `${cleanName} quedó registrado y seleccionado.`,
          status: "success",
          duration: 3500,
          isClosable: true,
        });
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.message ||
          err?.message ||
          "No se pudo completar la operación en SAP B1."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const fieldsReadOnly = view === "EDIT" && !isEditUnlocked;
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
        borderColor: view === "EDIT" ? "green.400" : "gray.200",
        isReadOnly: false,
      };

  const isDestructiveConfirm = confirmKind === "DEACTIVATE" || confirmKind === "DELETE";

  const headerTitle =
    view === "CONFIRM"
      ? confirmKind === "DELETE"
        ? "Confirmar Eliminación en SAP"
        : confirmKind === "DEACTIVATE"
        ? "Confirmar Desactivación en SAP"
        : confirmKind === "EDIT"
        ? "Confirmar Cambios de Contacto"
        : "Confirmar Nuevo Contacto en SAP"
      : view === "EDIT"
      ? isEditUnlocked
        ? "Editar Persona de Contacto"
        : "Detalle de Persona de Contacto"
      : view === "LIST"
      ? "Personas de Contacto"
      : "Agregar Persona de Contacto";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnOverlayClick={false}
      closeOnEsc={false}
      size={{ base: "full", sm: "lg" }}
      isCentered
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent borderRadius={{ base: "none", sm: "2xl" }} overflow="hidden" mx={{ base: 0, sm: 3 }}>
        <ModalHeader
          bg="linear-gradient(135deg, #064e3b 0%, #0d6334 100%)"
          color="white"
          py={3.5}
          px={5}
        >
          <HStack spacing={2.5} pr={8}>
            <Box p={1.5} bg="whiteAlpha.200" borderRadius="lg">
              {view === "CONFIRM" ? (
                <CheckCircle2 size={16} color="white" />
              ) : view === "EDIT" ? (
                <Pencil size={16} color="white" />
              ) : view === "LIST" ? (
                <Users size={16} color="white" />
              ) : (
                <UserPlus size={16} color="white" />
              )}
            </Box>
            <VStack align="start" spacing={0}>
              <Text fontSize="sm" fontWeight="800">
                {headerTitle}
              </Text>
              <Text fontSize="11px" color="whiteAlpha.800" fontWeight="500">
                Sincronización directa en SAP B1 (ContactEmployees) vía Service Layer
              </Text>
            </VStack>
          </HStack>
        </ModalHeader>
        <ModalCloseButton color="white" top={3.5} right={3.5} />

        <ModalBody py={4} px={5} bg="#f8fafc">
          <VStack align="stretch" spacing={3.5}>
            <Box p={2.5} bg="white" borderRadius="lg" border="1px solid" borderColor="gray.200">
              <Flex justify="space-between" align="center" wrap="wrap" gap={1.5}>
                <Text fontSize="xs" fontWeight="800" color="gray.800" wordBreak="break-word">
                  {cardName}
                </Text>
                <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="10px">
                  {cardCode}
                </Badge>
              </Flex>
            </Box>

            {errorMsg && (
              <Box p={2.5} bg="#fef2f2" border="1px solid #fecaca" borderRadius="lg">
                <Text fontSize="xs" color="#991b1b" fontWeight="700">
                  ⚠️ {errorMsg}
                </Text>
              </Box>
            )}

            {(!hasBpPhone || !hasBpEmail) && view !== "LIST" && !isDestructiveConfirm && (
              <Box p={2.5} bg="#fffbeb" border="1px solid #fde68a" borderRadius="lg">
                <Text fontSize="11px" color="#92400e" fontWeight="600">
                  💡 Este cliente antiguo tiene vacío el {!hasBpPhone ? "teléfono" : ""}
                  {!hasBpPhone && !hasBpEmail ? " y " : ""}
                  {!hasBpEmail ? "correo" : ""} principal en SAP; se completará automáticamente con estos datos para que SAP permita el registro.
                </Text>
              </Box>
            )}

            {view === "LIST" && (
              <Box p={3.5} bg="white" borderRadius="xl" border="1px solid" borderColor="gray.200">
                <Flex justify="space-between" align="center" mb={3} gap={2}>
                  <VStack align="start" spacing={0}>
                    <Text fontSize="11px" fontWeight="800" color="#166534" textTransform="uppercase">
                      Contactos Registrados en SAP ({contactsList.length})
                    </Text>
                    <Text fontSize="11px" color="gray.500">
                      Toca uno para verlo, pulsa ✏️ para editar o "+ Nuevo" para registrar otro.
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

                {isLoadingProfile ? (
                  <HStack spacing={2} py={4} justify="center">
                    <Spinner size="sm" color="green.600" />
                    <Text fontSize="xs" color="gray.500">
                      Cargando contactos desde SAP...
                    </Text>
                  </HStack>
                ) : (
                  <VStack align="stretch" spacing={2} maxH="240px" overflowY="auto" pr={1}>
                    {contactsList.map((c, idx) => {
                      const isInactive = String(c.Active || "").toUpperCase() === "TNO";
                      return (
                        <Flex
                          key={c.InternalCode ?? `${c.Name}-${idx}`}
                          p={2.5}
                          borderRadius="lg"
                          bg="gray.100"
                          border="1px solid"
                          borderColor="gray.200"
                          _hover={{ borderColor: "green.400", bg: "gray.50" }}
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
                            </HStack>
                            <Text fontSize="11px" color="gray.600" noOfLines={1}>
                              {[c.MobilePhone || c.Phone1, c.E_Mail].filter(Boolean).join(" • ") ||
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
                                onClick={() => openEditForm(c, false)}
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
                )}
              </Box>
            )}

            {(view === "NEW" || view === "EDIT") && (
              <Box
                p={3.5}
                bg="white"
                borderRadius="xl"
                border={view === "EDIT" && isEditUnlocked ? "1.5px solid" : "1px solid"}
                borderColor={view === "EDIT" && isEditUnlocked ? "green.500" : "gray.200"}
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
                          setView("LIST");
                        }}
                      />
                    )}
                    <Text fontSize="11px" fontWeight="800" color="#166534" textTransform="uppercase">
                      {view === "EDIT"
                        ? isEditUnlocked
                          ? "Editando Persona de Contacto"
                          : "Persona de Contacto (Solo Lectura)"
                        : "Persona de Contacto en la Empresa (ContactEmployees)"}
                    </Text>
                  </HStack>

                  {view === "EDIT" && (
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
                    />
                  </FormControl>

                  <FormControl isRequired={!hasBpEmail}>
                    <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                      Email de Contacto
                    </FormLabel>
                    <Input
                      size="sm"
                      borderRadius="md"
                      type="email"
                      placeholder="kmori@empresa.com"
                      maxLength={100}
                      value={email}
                      onChange={(e) => {
                        if (fieldsReadOnly) return;
                        setEmail(e.target.value);
                        if (errorMsg) setErrorMsg("");
                      }}
                      {...inputAppearance}
                    />
                  </FormControl>
                </Grid>
              </Box>
            )}

            {view === "CONFIRM" && (
              <Box
                p={3.5}
                bg="white"
                borderRadius="xl"
                border="1.5px solid"
                borderColor={isDestructiveConfirm ? "red.300" : "green.400"}
              >
                <Text
                  fontSize="11px"
                  fontWeight="800"
                  color={isDestructiveConfirm ? "red.700" : "#166534"}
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

                {confirmKind === "DELETE" && deletingContact && (
                  <Box p={2.5} bg="red.50" borderRadius="lg">
                    <Text fontSize="xs" color="red.800" fontWeight="700">
                      {deletingContact.Name}
                    </Text>
                    <Text fontSize="11px" color="red.700" mt={0.5}>
                      Se eliminará permanentemente de ContactEmployees en SAP B1. SAP solo permite eliminarlo si no tiene cotizaciones, pedidos o facturas asociadas.
                    </Text>
                  </Box>
                )}

                {confirmKind === "DEACTIVATE" && deactivatingContact && (
                  <Box p={2.5} bg="red.50" borderRadius="lg">
                    <Text fontSize="xs" color="red.800" fontWeight="700">
                      {deactivatingContact.Name}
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
              </Box>
            )}
          </VStack>
        </ModalBody>

        <ModalFooter bg="gray.50" borderTop="1px solid" borderColor="gray.200" py={3} px={5}>
          <HStack spacing={2} w={{ base: "full", sm: "auto" }} justify="flex-end">
            {view === "CONFIRM" ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<ArrowLeft size={14} />}
                  onClick={() => {
                    setErrorMsg("");
                    setView(
                      isDestructiveConfirm
                        ? "LIST"
                        : confirmKind === "EDIT"
                        ? "EDIT"
                        : "NEW"
                    );
                  }}
                  isDisabled={isSaving}
                >
                  Volver
                </Button>
                <Button
                  size="sm"
                  bg={isDestructiveConfirm ? "red.600" : "#166534"}
                  color="white"
                  _hover={{ bg: isDestructiveConfirm ? "red.700" : "#14532d" }}
                  leftIcon={<CheckCircle2 size={15} />}
                  onClick={handleConfirmSend}
                  isLoading={isSaving}
                  loadingText={confirmKind === "DELETE" ? "Eliminando en SAP..." : "Guardando en SAP..."}
                >
                  {confirmKind === "DELETE" ? "Confirmar y Eliminar en SAP" : "Confirmar y Guardar en SAP"}
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={onClose} isDisabled={isSaving}>
                  Cerrar
                </Button>
                {(view === "NEW" || (view === "EDIT" && isEditUnlocked)) && (
                  <Button
                    size="sm"
                    bg="#166534"
                    color="white"
                    _hover={{ bg: "#14532d" }}
                    leftIcon={<CheckCircle2 size={15} />}
                    onClick={handleProceedToConfirm}
                  >
                    Continuar y Confirmar
                  </Button>
                )}
              </>
            )}
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
